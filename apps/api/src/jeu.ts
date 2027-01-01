// Moteur de questions : aucune dépendance à une requête HTTP, utilisable aussi depuis un Durable Object.
import { bonneReponse, corriger, dureeMs, MARGE_MS, NB_QUESTIONS, PASSAGES_FETE, type FeteActive, pointsPour, presenter, THEMES_BOSS, TYPES_QUIZ, type Question } from "@quiz/game";
import type { Pool, PoolClient } from "pg";

export class Refus extends Error {
  constructor(message: string, readonly statut: 400 | 403 | 404 | 409 = 400) {
    super(message);
  }
}

export const MOIS = `date_trunc('month', now() at time zone 'Europe/Paris')::date`;

export async function transaction<T>(pool: Pool, travail: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await pool.connect();
  try {
    await db.query("begin");
    const resultat = await travail(db);
    await db.query("commit");
    return resultat;
  } catch (erreur) {
    await db.query("rollback");
    throw erreur;
  } finally {
    db.release();
  }
}

/** Un thème est « tout », un testament (« ancien », « nouveau ») ou le nom court d'une catégorie. */
export const filtreTheme = (parametre: string) =>
  // « tout » veut dire toute la Bible : la culture chrétienne du Boss Final reste à part.
  `((${parametre} = 'tout' and coalesce(c.slug, '') not in (${THEMES_BOSS.map((t) => `'${t}'`).join(", ")})) or c.testament = ${parametre} or c.slug = ${parametre})`;

export async function themeValide(db: Pool | PoolClient, theme: unknown): Promise<string> {
  if (theme === "tout" || theme === "ancien" || theme === "nouveau") return theme;
  if (typeof theme === "string" && (await db.query(`select 1 from categories where slug = $1`, [theme])).rowCount) return theme;
  throw new Refus("Thème inconnu.");
}

export function niveauValide(niveau: unknown): number {
  if (niveau === 1 || niveau === 2 || niveau === 3) return niveau;
  throw new Refus("Niveau inconnu.");
}

/** « Aléatoire » : un thème et un niveau parmi ceux qui ont de quoi faire une partie complète. */
export async function tirerAuSort(db: Pool | PoolClient): Promise<{ theme: string; niveau: number }> {
  const { rows } = await db.query(
    `with themes(theme) as (
       select unnest(array['tout', 'ancien', 'nouveau']) union all select slug from categories where testament is not null
     )
     select theme, niveau from themes cross join generate_series(1, 3) niveau
     where (
       select count(distinct case when q.type_jeu = 'qui_suis_je' then q.reponse_correcte else q.id::text end)
       from questions q left join categories c on c.id = q.categorie_id
       where q.statut = 'publie' and q.difficulte = niveau and q.type_jeu = any($1) and ${filtreTheme("themes.theme")}
     ) >= $2
     order by random() limit 1`,
    [TYPES_QUIZ, NB_QUESTIONS],
  );
  if (rows.length === 0) throw new Refus("Pas encore assez de questions pour tirer une partie au sort.", 409);
  return rows[0];
}

// « filtre » porte sur la question (q) ou sa catégorie (c) et lit ses valeurs à partir de $4.
async function tirer(db: Pool | PoolClient, filtre: string, valeurs: unknown[], joueurs: string[], vide: string): Promise<string[]> {
  // Deux devinettes sur le même personnage ne tombent jamais dans la même partie.
  const { rows } = await db.query(
    `select id from (
       select distinct on (cle) id, vue from (
         select q.id, case when q.type_jeu = 'qui_suis_je' then q.reponse_correcte else q.id::text end as cle,
           exists (select 1 from points_classement p where p.question_id = q.id and p.user_id = any($2) and p.mois = ${MOIS}) as vue
         from questions q left join categories c on c.id = q.categorie_id
         where q.statut = 'publie' and q.type_jeu = any($1) and ${filtre}
       ) candidates
       order by cle, vue, random()
     ) tirage
     order by vue, random() limit $3`,
    [TYPES_QUIZ, joueurs, NB_QUESTIONS, ...valeurs],
  );
  if (rows.length === 0) throw new Refus(vide, 409);
  return rows.map((l) => l.id);
}

/** Tire des questions publiées, en priorité celles que les joueurs n'ont pas encore vues ce mois-ci. */
export const tirerQuestions = (db: Pool | PoolClient, theme: string, niveau: number, joueurs: string[]) =>
  tirer(db, `q.difficulte = $4 and ${filtreTheme("$5")}`, [niveau, theme], joueurs, "Pas encore de questions pour ce thème et ce niveau.");

/** Le quiz d'une fête : tous les niveaux mêlés, sur les passages qui la racontent. */
export const tirerQuestionsFete = (db: Pool | PoolClient, fete: FeteActive, joueurs: string[]) =>
  tirer(db, `q.reference_biblique ~ $4`, [PASSAGES_FETE[fete]], joueurs, "Pas encore de questions pour cette fête.");

export async function creerPartie(db: Pool | PoolClient, userId: string, questions: string[]): Promise<string> {
  const { rows } = await db.query(`insert into parties (user_id, question_ids) values ($1, $2) returning id`, [userId, questions]);
  return rows[0].id;
}

interface Partie {
  id: string;
  defi_id: string | null;
  question_ids: string[];
  position: number;
  points: number;
  bonnes: number;
  ecoule_ms: number | null;
}

// Verrouille le défi puis la partie, toujours dans cet ordre, pour que deux réponses simultanées se suivent.
async function verrouiller(db: PoolClient, userId: string, partieId: string): Promise<Partie> {
  const trouvee = await db.query(`select defi_id from parties where id = $1 and user_id = $2`, [partieId, userId]);
  if (!trouvee.rowCount) throw new Refus("Partie introuvable.", 404);
  const defiId: string | null = trouvee.rows[0].defi_id;
  let ouvert = true;
  if (defiId) {
    const { rows } = await db.query(`select statut = 'accepte' and expire_le > now() as ouvert from defis where id = $1 for update`, [defiId]);
    ouvert = rows[0].ouvert;
  }
  const { rows } = await db.query(
    `select id, defi_id, question_ids, position, points, bonnes,
       (extract(epoch from clock_timestamp() - servie_le) * 1000)::int as ecoule_ms
     from parties where id = $1 for update`,
    [partieId],
  );
  const partie = rows[0] as Partie;
  if (!ouvert && partie.position < partie.question_ids.length) throw new Refus("Ce défi est terminé.", 409);
  return partie;
}

async function lireQuestion(db: PoolClient, id: string) {
  const { rows } = await db.query(
    `select type_jeu, contenu, options, reponse_correcte, reference_biblique, difficulte, categorie_id, texte_contexte, lien_bible
     from questions where id = $1`,
    [id],
  );
  return rows[0] as (Question & { categorie_id: number | null; texte_contexte: string | null; lien_bible: string | null }) | undefined;
}

async function avancer(db: PoolClient, partie: Partie, juste: boolean, points: number) {
  partie.position += 1;
  partie.points += points;
  partie.bonnes += juste ? 1 : 0;
  partie.ecoule_ms = null;
  const fini = partie.position >= partie.question_ids.length;
  await db.query(
    `update parties set position = $2, points = $3, bonnes = $4, servie_le = null,
       terminee_le = case when $5 then now() end where id = $1`,
    [partie.id, partie.position, partie.points, partie.bonnes, fini],
  );
  if (fini && partie.defi_id) {
    await db.query(
      `update defis set statut = 'termine'
       where id = $1 and (select count(*) from parties where defi_id = $1 and terminee_le is not null) = 2`,
      [partie.defi_id],
    );
  }
}

const bilan = (partie: Partie) => ({ fini: true as const, points: partie.points, bonnes: partie.bonnes, total: partie.question_ids.length });

/** Sert la question en cours. La redemander ne remet pas le chrono à zéro. */
export function servirQuestion(pool: Pool, userId: string, partieId: string) {
  return transaction(pool, async (db) => {
    const partie = await verrouiller(db, userId, partieId);
    while (partie.position < partie.question_ids.length) {
      const id = partie.question_ids[partie.position]!;
      const q = await lireQuestion(db, id);
      // Question supprimée entre-temps, ou abandonnée au-delà du délai : on passe à la suivante.
      if (!q || (partie.ecoule_ms !== null && partie.ecoule_ms > dureeMs(q.type_jeu) + MARGE_MS)) {
        await avancer(db, partie, false, 0);
        continue;
      }
      if (partie.ecoule_ms === null) {
        await db.query(`update parties set servie_le = clock_timestamp() where id = $1`, [partie.id]);
        // Noté dès l'affichage : quitter pour chercher la réponse ne redonne pas de points.
        await db.query(
          `insert into points_classement (user_id, question_id, mois, partie_id, categorie_id)
           values ($1, $2, ${MOIS}, $3, $4) on conflict do nothing`,
          [userId, id, partie.id, q.categorie_id],
        );
      }
      return {
        fini: false as const,
        position: partie.position,
        total: partie.question_ids.length,
        restant_ms: Math.max(0, dureeMs(q.type_jeu) - (partie.ecoule_ms ?? 0)),
        question: presenter(q),
      };
    }
    return bilan(partie);
  });
}

export function repondre(pool: Pool, userId: string, partieId: string, position: number, reponse: string) {
  return transaction(pool, async (db) => {
    const partie = await verrouiller(db, userId, partieId);
    if (partie.position !== position || partie.ecoule_ms === null) throw new Refus("Réponse déjà enregistrée.", 409);
    const id = partie.question_ids[position]!;
    const q = await lireQuestion(db, id);
    if (!q) throw new Refus("Question retirée.", 409);
    const aTemps = partie.ecoule_ms <= dureeMs(q.type_jeu) + MARGE_MS;
    const juste = aTemps && corriger(q, reponse);
    const points = juste ? pointsPour(q, partie.ecoule_ms) : 0;
    await db.query(`update points_classement set points = $4 where user_id = $1 and question_id = $2 and partie_id = $3`, [userId, id, partieId, points]);
    await avancer(db, partie, juste, points);
    return {
      juste,
      a_temps: aTemps,
      points,
      bonne_reponse: bonneReponse(q),
      reference: q.reference_biblique,
      contexte: q.texte_contexte,
      lien: q.lien_bible?.startsWith("https://") ? q.lien_bible : null,
      fini: partie.position >= partie.question_ids.length,
    };
  });
}
