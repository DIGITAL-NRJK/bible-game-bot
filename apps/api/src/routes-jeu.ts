import { estFeteActive, TYPES_QUIZ } from "@quiz/game";
import { Hono, type Context } from "hono";
import type { Pool } from "pg";
import type { creerAuth } from "./auth";
import { classement } from "./classement";
import { nouveauCodeRecuperation } from "./recuperation";
import { creerDefi, jouerDefi, listerDefis, repondreDefi } from "./defis";
import type { Env } from "./env";
import { creerPartie, niveauValide, Refus, repondre, servirQuestion, themeValide, tirerAuSort, tirerQuestions, tirerQuestionsFete } from "./jeu";

type Liaisons = { Bindings: Env; Variables: { pool: Pool; auth: ReturnType<typeof creerAuth>; moi: string } };

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function identifiant(c: Context<Liaisons>): string {
  const id = c.req.param("id") ?? "";
  if (!ID.test(id)) throw new Refus("Introuvable.", 404);
  return id;
}
const corps = async (c: Context<Liaisons>) => ((await c.req.json().catch(() => null)) ?? {}) as Record<string, unknown>;

export const jeu = new Hono<Liaisons>();

// Tout ce qui suit demande un joueur connecté.
jeu.use(async (c, next) => {
  const session = await c.var.auth.api.getSession({ headers: c.req.raw.headers });
  if (!session) return c.json({ erreur: "Connecte-toi d'abord." }, 401);
  if (session.user.enAttente) return c.json({ erreur: "Un responsable doit d'abord accepter ton arrivée." }, 403);
  c.set("moi", session.user.id);
  await next();
});

jeu.get("/recuperation", async (c) => {
  const { rows } = await c.var.pool.query(`select "codeRecuperation" is not null as existe from "user" where id = $1`, [c.var.moi]);
  return c.json(rows[0]);
});

jeu.post("/recuperation", async (c) => {
  const code = await nouveauCodeRecuperation(c.var.pool, c.var.moi);
  if (!code) throw new Refus("Réservé aux joueurs.", 403);
  return c.json({ code });
});

// « jouable » : au moins une question pour le quiz solo et les défis.
jeu.get("/themes", async (c) => {
  const { rows } = await c.var.pool.query(
    `select slug, nom, testament,
       exists (select 1 from questions q where q.categorie_id = c.id and q.statut = 'publie' and q.type_jeu = any($1)) as jouable
     from categories c order by id`,
    [TYPES_QUIZ],
  );
  return c.json(rows);
});

// « hasard » comme thème : le serveur tire aussi le niveau, et les renvoie pour l'affichage.
async function choix(pool: Pool, theme: unknown, niveau: unknown) {
  if (theme === "hasard") return tirerAuSort(pool);
  return { theme: await themeValide(pool, theme), niveau: niveauValide(niveau) };
}

jeu.post("/parties", async (c) => {
  const demande = await corps(c);
  if (demande.fete !== undefined) {
    if (!estFeteActive(demande.fete)) throw new Refus("Fête inconnue.");
    const questions = await tirerQuestionsFete(c.var.pool, demande.fete, [c.var.moi]);
    return c.json({ id: await creerPartie(c.var.pool, c.var.moi, questions) }, 201);
  }
  const { theme, niveau } = await choix(c.var.pool, demande.theme, demande.niveau);
  const questions = await tirerQuestions(c.var.pool, theme, niveau, [c.var.moi]);
  return c.json({ id: await creerPartie(c.var.pool, c.var.moi, questions), theme, niveau }, 201);
});

jeu.post("/parties/:id/question", async (c) => c.json(await servirQuestion(c.var.pool, c.var.moi, identifiant(c))));

jeu.post("/parties/:id/reponse", async (c) => {
  const { position, reponse } = await corps(c);
  if (!Number.isInteger(position) || typeof reponse !== "string" || reponse.length > 500) throw new Refus("Réponse illisible.");
  return c.json(await repondre(c.var.pool, c.var.moi, identifiant(c), position as number, reponse));
});

// Les membres que l'on peut défier : pseudo seulement, avec un repère si deux pseudos sont identiques.
jeu.get("/membres", async (c) => {
  const { rows } = await c.var.pool.query(
    `select u.id, case when count(*) over (partition by lower(u.name)) > 1 then u.name || ' #' || left(md5(u.id), 3) else u.name end as pseudo
     from "user" u left join preferences p on p.user_id = u.id
     where u.id <> $1 and u.role <> 'admin' and not u."enAttente" and coalesce(p.recoit_defis, true)
     order by lower(u.name) limit 500`,
    [c.var.moi],
  );
  return c.json(rows);
});

jeu.get("/defis", async (c) => c.json(await listerDefis(c.var.pool, c.var.moi)));

jeu.post("/defis", async (c) => {
  const { adversaire, ...demande } = await corps(c);
  if (typeof adversaire !== "string" || adversaire.length > 100) throw new Refus("Choisis un membre.");
  const { theme, niveau } = await choix(c.var.pool, demande.theme, demande.niveau);
  const id = await creerDefi(c.var.pool, c.var.moi, adversaire, theme, niveau);
  return c.json({ id, theme, niveau }, 201);
});

for (const [action, accepte] of [["accepter", true], ["refuser", false]] as const) {
  jeu.post(`/defis/:id/${action}`, async (c) => {
    await repondreDefi(c.var.pool, c.var.moi, identifiant(c), accepte);
    return c.json({ ok: true });
  });
}

jeu.post("/defis/:id/jouer", async (c) => c.json({ id: await jouerDefi(c.var.pool, c.var.moi, identifiant(c)) }));

jeu.get("/classement", async (c) => {
  const periode = c.req.query("periode") === "tout" ? "tout" : "mois";
  const theme = await themeValide(c.var.pool, c.req.query("theme") ?? "tout");
  return c.json(await classement(c.var.pool, c.var.moi, periode, theme));
});

jeu.get("/preferences", async (c) => {
  const { rows } = await c.var.pool.query(`select recoit_defis, dans_classements from preferences where user_id = $1`, [c.var.moi]);
  return c.json(rows[0] ?? { recoit_defis: true, dans_classements: true });
});

jeu.put("/preferences", async (c) => {
  const { recoit_defis, dans_classements } = await corps(c);
  if (typeof recoit_defis !== "boolean" || typeof dans_classements !== "boolean") throw new Refus("Réglage illisible.");
  await c.var.pool.query(
    `insert into preferences (user_id, recoit_defis, dans_classements) values ($1, $2, $3)
     on conflict (user_id) do update set recoit_defis = $2, dans_classements = $3`,
    [c.var.moi, recoit_defis, dans_classements],
  );
  return c.json({ ok: true });
});
