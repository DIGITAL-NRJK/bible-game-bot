// Tire l'énigme d'une case du plateau. Aucune dépendance à une requête HTTP : appelé depuis le Durable Object.
import type { Demande, Enigme } from "@quiz/game";
import type { Pool } from "pg";

// Les 66 livres dans l'ordre de la Bible Segond.
export const LIVRES = (
  "Genèse,Exode,Lévitique,Nombres,Deutéronome,Josué,Juges,Ruth,1 Samuel,2 Samuel,1 Rois,2 Rois,1 Chroniques,2 Chroniques," +
  "Esdras,Néhémie,Esther,Job,Psaumes,Proverbes,Ecclésiaste,Cantique des cantiques,Ésaïe,Jérémie,Lamentations,Ézéchiel,Daniel," +
  "Osée,Joël,Amos,Abdias,Jonas,Michée,Nahum,Habacuc,Sophonie,Aggée,Zacharie,Malachie,Matthieu,Marc,Luc,Jean,Actes,Romains," +
  "1 Corinthiens,2 Corinthiens,Galates,Éphésiens,Philippiens,Colossiens,1 Thessaloniciens,2 Thessaloniciens,1 Timothée," +
  "2 Timothée,Tite,Philémon,Hébreux,Jacques,1 Pierre,2 Pierre,1 Jean,2 Jean,3 Jean,Jude,Apocalypse"
).split(",");

function melanger<T>(liste: readonly T[], hasard: () => number): T[] {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [copie[i], copie[j]] = [copie[j]!, copie[i]!];
  }
  return copie;
}

/** Livres à ranger : 4 éloignés en facile, 5 en moyen, 6 proches les uns des autres en difficile. */
export function livresARanger(niveau: number, hasard: () => number = Math.random): Enigme {
  const nombre = niveau + 3;
  const fenetre = niveau === 1 ? LIVRES.length : niveau === 2 ? 30 : 12;
  const debut = Math.floor(hasard() * (LIVRES.length - fenetre + 1));
  const rangs = melanger([...Array(fenetre).keys()], hasard).slice(0, nombre).map((i) => debut + i);
  const ordre = rangs.sort((a, b) => a - b).map((i) => LIVRES[i]!);
  let choix = melanger(ordre, hasard);
  if (choix.join() === ordre.join()) choix = [...choix].reverse();
  return { cle: `ordre:${ordre.join("|")}`, genre: "ordre", enonce: "Range ces livres dans l'ordre de la Bible.", choix, reference: null, solution: JSON.stringify(ordre) };
}

interface Ligne {
  id: string;
  type_jeu: string;
  contenu: string;
  options: string[];
  reponse_correcte: string;
  reference_biblique: string | null;
  lien_bible?: string | null;
}

export function enigmeDepuis(q: Ligne, niveau: number, hasard: () => number = Math.random): Enigme {
  const base = { cle: q.id, reference: q.reference_biblique, solution: q.reponse_correcte,
    lien: q.lien_bible?.startsWith("https://") ? q.lien_bible : null };
  switch (q.type_jeu) {
    case "qui_suis_je":
      return { ...base, genre: "devinette", enonce: "Qui suis-je ?", indices: q.options };
    case "memorisation":
    case "par_coeur":
      // En difficile, le verset entier est à écrire : seule la référence est donnée.
      if (niveau === 3) {
        return { ...base, genre: "verset", enonce: `Écris de mémoire : ${q.reference_biblique}`, solution: q.contenu };
      }
      return { ...base, genre: "trous", enonce: q.options[0] ?? "", verset: q.contenu };
    case "ordre":
      return { ...base, genre: "ordre", enonce: q.contenu, choix: melanger(q.options, hasard), solution: JSON.stringify(q.options) };
    default:
      return { ...base, genre: "choix", enonce: q.contenu, choix: melanger(q.options, hasard) };
  }
}

const TYPES_DE: Record<string, string[]> = {
  par_coeur: ["memorisation", "par_coeur"],
  qui_a_dit: ["qui_a_dit"],
  qui_suis_je: ["qui_suis_je"],
  qcm: ["qcm"],
};

async function chercher(db: Pool, types: string[], theme: string | null, niveau: number, vues: string[]): Promise<Ligne | undefined> {
  // Le bon niveau d'abord, puis une question pas encore posée dans la partie.
  const { rows } = await db.query(
    `select q.id, q.type_jeu, q.contenu, q.options, q.reponse_correcte, q.reference_biblique, q.lien_bible
     from questions q left join categories c on c.id = q.categorie_id
     where q.statut = 'publie' and q.type_jeu = any($1)
       and (case when $2::text is null then coalesce(c.slug, '') not in ('theologie', 'histoire-eglise', 'peres-eglise') else c.slug = $2 end)
       and (q.type_jeu <> 'memorisation' or $3 <> 3 or q.reference_biblique is not null)
     order by (q.difficulte <> $3), (q.id::text = any($4)), random() limit 1`,
    [types, theme, niveau, vues],
  );
  return rows[0];
}

export async function tirerEnigme(db: Pool, { defi, theme, niveau }: Demande, vues: string[]): Promise<Enigme | null> {
  if (defi === "ordre") return livresARanger(niveau);
  // Tant qu'un format n'a pas ses questions, un QCM le remplace : la partie ne se bloque jamais.
  const q =
    (await chercher(db, TYPES_DE[defi]!, theme, niveau, vues)) ??
    (await chercher(db, ["qcm"], theme, niveau, vues)) ??
    (theme ? await chercher(db, ["qcm"], null, niveau, vues) : undefined);
  return q ? enigmeDepuis(q, niveau) : null;
}
