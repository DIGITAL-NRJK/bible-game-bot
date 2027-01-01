import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { Pool } from "pg";
import { creerAuth } from "./auth";
import { chiffrer, dechiffrer, genererCode, hacher, normaliserCode } from "./codes";
import type { Env } from "./env";
import { Refus } from "./jeu";
import { connecterPlateau, plateau } from "./routes-plateau";
import { jeu } from "./routes-jeu";

type Variables = { pool: Pool; auth: ReturnType<typeof creerAuth> };
export const app = new Hono<{ Bindings: Env; Variables: Variables }>().basePath("/api");

// Avant les en-têtes de sécurité : la réponse WebSocket ne doit pas être réécrite.
app.get("/plateau/:code/ws", connecterPlateau);

app.use(secureHeaders());

// Toute écriture doit venir de notre propre site.
app.use(async (c, next) => {
  if (!["GET", "HEAD"].includes(c.req.method) && c.req.header("origin") !== new URL(c.env.APP_URL).origin) {
    return c.json({ erreur: "Origine refusée." }, 403);
  }
  await next();
});

app.use(async (c, next) => {
  const ip = c.req.header("cf-connecting-ip") ?? "local";
  const limiteur = c.req.path.endsWith("/sign-in/anonymous") ? c.env.LIMITE_CODE : c.env.LIMITE_AUTH;
  if (limiteur && !(await limiteur.limit({ key: ip })).success) {
    return c.json({ erreur: "Trop d'essais. Réessaie dans une minute." }, 429);
  }
  await next();
});

app.get("/sante", (c) => c.json({ ok: true }));

app.get("/contact", (c) => c.json({ email: c.env.CONTACT_EMAIL ?? null }));

// Une connexion par requête : un Worker ne peut pas la réutiliser d'une requête à l'autre.
app.use(async (c, next) => {
  const pool = new Pool({ connectionString: c.env.DATABASE_URL, max: 3 });
  c.set("pool", pool);
  c.set("auth", creerAuth(c.env, pool));
  try {
    await next();
  } finally {
    c.executionCtx.waitUntil(pool.end());
  }
});

app.on(["GET", "POST"], "/auth/*", (c) => c.var.auth.handler(c.req.raw));

// --- Administration : réservée aux rôles admin et animateur ---
async function responsable(auth: Variables["auth"], entetes: Headers) {
  const session = await auth.api.getSession({ headers: entetes });
  return session && ["admin", "animateur"].includes(session.user.role) ? session.user : null;
}

// Le code est placé après « # » : le navigateur ne l'envoie pas dans l'adresse demandée au serveur.
const lienPour = (appUrl: string, code: string) => `${new URL(appUrl).origin}/#code=${code}`;
const placesValides = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 300;
const ID = /^[0-9a-f-]{36}$/;

async function nouveauCode(secret: string) {
  const code = genererCode();
  return { code, empreinte: await hacher(normaliserCode(code)), chiffre: await chiffrer(code, secret) };
}

async function journaliser(pool: Pool, userId: string, action: string, cible: string) {
  await pool.query(`insert into journal_admin (user_id, action, cible) values ($1, $2, $3)`, [userId, action, cible]);
}

app.get("/admin/invitations", async (c) => {
  if (!(await responsable(c.var.auth, c.req.raw.headers))) return c.json({ erreur: "Accès refusé." }, 403);
  const { rows } = await c.var.pool.query(
    `select id, libelle, utilisations, max_utilisations, revoquee, code_chiffre from invitations order by revoquee, cree_le desc limit 100`,
  );
  const liste = await Promise.all(
    rows.map(async ({ code_chiffre, ...invitation }) => {
      const code = code_chiffre && !invitation.revoquee ? await dechiffrer(code_chiffre, c.env.BETTER_AUTH_SECRET) : null;
      return { ...invitation, lien: code ? lienPour(c.env.APP_URL, code) : null };
    }),
  );
  return c.json(liste);
});

app.post("/admin/invitations", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const corps: unknown = await c.req.json().catch(() => null);
  const { libelle, places } = (corps ?? {}) as Record<string, unknown>;
  if (typeof libelle !== "string" || !libelle.trim() || libelle.length > 60 || !placesValides(places)) {
    return c.json({ erreur: "Nom du groupe (60 max) et places (1 à 300) requis." }, 400);
  }
  const { code, empreinte, chiffre } = await nouveauCode(c.env.BETTER_AUTH_SECRET);
  const { rows } = await c.var.pool.query(
    `insert into invitations (code_hash, code_chiffre, libelle, max_utilisations, cree_par) values ($1, $2, $3, $4, $5) returning id`,
    [empreinte, chiffre, libelle.trim(), places, moi.id],
  );
  await journaliser(c.var.pool, moi.id, "invitation.creer", rows[0].id);
  return c.json({ id: rows[0].id, code, lien: lienPour(c.env.APP_URL, code) }, 201);
});

// Changer le plafond d'un lien.
app.patch("/admin/invitations/:id", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  const corps = (await c.req.json().catch(() => null)) as { places?: unknown } | null;
  if (!ID.test(id)) return c.json({ erreur: "Introuvable." }, 404);
  if (!placesValides(corps?.places)) return c.json({ erreur: "Places : de 1 à 300." }, 400);
  const resultat = await c.var.pool.query(
    `update invitations set max_utilisations = $2 where id = $1 and not revoquee and utilisations <= $2`,
    [id, corps.places],
  );
  if (resultat.rowCount !== 1) return c.json({ erreur: "Impossible : lien désactivé, ou déjà plus de joueurs que ce nombre." }, 409);
  await journaliser(c.var.pool, moi.id, "invitation.places", id);
  return c.json({ ok: true });
});

// Remplacer un lien qui a trop circulé : l'ancien cesse de marcher, les joueurs inscrits restent.
app.post("/admin/invitations/:id/remplacer", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  if (!ID.test(id)) return c.json({ erreur: "Introuvable." }, 404);
  const { code, empreinte, chiffre } = await nouveauCode(c.env.BETTER_AUTH_SECRET);
  const resultat = await c.var.pool.query(
    `update invitations set code_hash = $2, code_chiffre = $3 where id = $1 and not revoquee`,
    [id, empreinte, chiffre],
  );
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, "invitation.remplacer", id);
  return c.json({ code, lien: lienPour(c.env.APP_URL, code) });
});

app.delete("/admin/invitations/:id", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  if (!ID.test(id)) return c.json({ erreur: "Introuvable." }, 404);
  const resultat = await c.var.pool.query(`update invitations set revoquee = true where id = $1`, [id]);
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, "invitation.revoquer", id);
  return c.json({ ok: true });
});

// En dernier : le contrôle de session du jeu ne doit pas s'appliquer aux routes ci-dessus.
app.route("/jeu", jeu);
app.route("/jeu/plateau", plateau);

app.onError((erreur, c) => {
  if (erreur instanceof Refus) return c.json({ erreur: erreur.message }, erreur.statut);
  console.error(erreur.message);
  return c.json({ erreur: "Erreur interne." }, 500);
});
