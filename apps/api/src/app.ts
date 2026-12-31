import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { Pool } from "pg";
import { creerAuth } from "./auth";
import { genererCode, hacher, normaliserCode } from "./codes";
import type { Env } from "./env";

type Variables = { pool: Pool; auth: ReturnType<typeof creerAuth> };
export const app = new Hono<{ Bindings: Env; Variables: Variables }>().basePath("/api");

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

app.get("/admin/invitations", async (c) => {
  if (!(await responsable(c.var.auth, c.req.raw.headers))) return c.json({ erreur: "Accès refusé." }, 403);
  const { rows } = await c.var.pool.query(
    `select id, libelle, utilisations, max_utilisations, expire_le, revoquee from invitations order by cree_le desc limit 100`,
  );
  return c.json(rows);
});

app.post("/admin/invitations", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const corps: unknown = await c.req.json().catch(() => null);
  const { libelle, places, jours } = (corps ?? {}) as Record<string, unknown>;
  const entier = (v: unknown, max: number) => (Number.isInteger(v) && (v as number) >= 1 && (v as number) <= max ? (v as number) : null);
  if (typeof libelle !== "string" || !libelle.trim() || libelle.length > 60 || !entier(places, 100) || !entier(jours, 90)) {
    return c.json({ erreur: "Libellé (60 max), places (1 à 100) et durée (1 à 90 jours) requis." }, 400);
  }
  const code = genererCode();
  const { rows } = await c.var.pool.query(
    `insert into invitations (code_hash, libelle, max_utilisations, expire_le, cree_par)
     values ($1, $2, $3, now() + make_interval(days => $4), $5) returning id`,
    [await hacher(normaliserCode(code)), libelle.trim(), places, jours, moi.id],
  );
  await c.var.pool.query(`insert into journal_admin (user_id, action, cible) values ($1, 'invitation.creer', $2)`, [moi.id, rows[0].id]);
  // Le code n'est montré qu'ici : la base ne garde que son empreinte.
  return c.json({ id: rows[0].id, code }, 201);
});

app.delete("/admin/invitations/:id", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  if (!/^[0-9a-f-]{36}$/.test(id)) return c.json({ erreur: "Introuvable." }, 404);
  const resultat = await c.var.pool.query(`update invitations set revoquee = true where id = $1`, [id]);
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await c.var.pool.query(`insert into journal_admin (user_id, action, cible) values ($1, 'invitation.revoquer', $2)`, [moi.id, id]);
  return c.json({ ok: true });
});

app.onError((erreur, c) => {
  console.error(erreur.message);
  return c.json({ erreur: "Erreur interne." }, 500);
});
