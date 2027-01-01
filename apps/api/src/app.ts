import { Hono } from "hono";
import { secureHeaders } from "hono/secure-headers";
import { estFete, estFeteActive, normaliserPseudo } from "@quiz/game";
import { Pool } from "pg";
import { creerAuth, identificationRecente } from "./auth";
import { chiffrer, dechiffrer, genererCode, hacher, normaliserCode } from "./codes";
import type { Env } from "./env";
import { Refus, transaction } from "./jeu";
import { nouveauCodeRecuperation } from "./recuperation";
import { enregistrerReglageFete, lireFetes } from "./fetes";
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
  const essaiDeCode = ["/sign-in/anonymous", "/sign-in/recuperation"].some((fin) => c.req.path.endsWith(fin));
  const limiteur = essaiDeCode ? c.env.LIMITE_CODE : c.env.LIMITE_AUTH;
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

// Public : la page d'entrée est décorée avant même la connexion.
app.get("/theme", async (c) => {
  const { actif, reglages } = await lireFetes(c.var.pool);
  return c.json({ fete: actif, message: (actif !== "aucun" && reglages[actif]?.message) || "" });
});

app.on(["GET", "POST"], "/auth/*", (c) => c.var.auth.handler(c.req.raw));

// --- Administration : réservée aux rôles admin et animateur ---
async function responsable(auth: Variables["auth"], entetes: Headers) {
  const session = await auth.api.getSession({ headers: entetes });
  if (!session || !["admin", "animateur"].includes(session.user.role)) return null;
  return { ...session.user, connecteLe: session.session.createdAt };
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
    `select id, libelle, utilisations, max_utilisations, revoquee, validation, code_chiffre from invitations order by revoquee, cree_le desc limit 100`,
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

// « Valider les nouveaux » : le lien reste le même, chaque arrivée attend l'accord d'un responsable.
app.patch("/admin/invitations/:id/validation", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  const corps = (await c.req.json().catch(() => null)) as { active?: unknown } | null;
  if (!ID.test(id)) return c.json({ erreur: "Introuvable." }, 404);
  if (typeof corps?.active !== "boolean") return c.json({ erreur: "Réglage illisible." }, 400);
  const resultat = await c.var.pool.query(`update invitations set validation = $2 where id = $1 and not revoquee`, [id, corps.active]);
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, corps.active ? "invitation.validation_activee" : "invitation.validation_coupee", id);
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

// Thème de fête, le même pour tout le monde.
app.get("/admin/theme", async (c) => {
  if (!(await responsable(c.var.auth, c.req.raw.headers))) return c.json({ erreur: "Accès refusé." }, 403);
  return c.json(await lireFetes(c.var.pool));
});

app.put("/admin/theme", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const corps = (await c.req.json().catch(() => null)) as { fete?: unknown } | null;
  if (!estFete(corps?.fete)) return c.json({ erreur: "Thème inconnu." }, 400);
  await c.var.pool.query(
    `insert into reglages_site (cle, valeur) values ('fete', $1) on conflict (cle) do update set valeur = excluded.valeur`,
    [corps.fete],
  );
  await journaliser(c.var.pool, moi.id, "theme.fete", corps.fete);
  return c.json({ ok: true });
});

// L'annonce et les dates d'une fête.
app.put("/admin/theme/:fete", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const fete = c.req.param("fete");
  if (!estFeteActive(fete)) return c.json({ erreur: "Thème inconnu." }, 404);
  await enregistrerReglageFete(c.var.pool, fete, await c.req.json().catch(() => null));
  await journaliser(c.var.pool, moi.id, "theme.reglage", fete);
  return c.json({ ok: true });
});

// --- Participants : seuls les comptes « joueur » sont visibles et modifiables ici ---
app.get("/admin/joueurs", async (c) => {
  if (!(await responsable(c.var.auth, c.req.raw.headers))) return c.json({ erreur: "Accès refusé." }, 403);
  // « updatedAt » est la date de dernière connexion, celle qui compte pour la suppression après 12 mois.
  const { rows } = await c.var.pool.query(
    `select u.id, case when count(*) over (partition by lower(u.name)) > 1 then u.name || ' #' || left(md5(u.id), 3) else u.name end as repere,
       u.name as pseudo, u."createdAt" as arrive_le, u."updatedAt" as vu_le, u."enAttente" as en_attente, u."invitationId" as groupe_id, i.libelle as groupe
     from "user" u left join invitations i on i.id = u."invitationId"
     where u.role = 'joueur' order by u."enAttente" desc, lower(u.name), u."createdAt" limit 1000`,
  );
  return c.json(rows);
});

app.post("/admin/joueurs/:id/accepter", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  const resultat = await c.var.pool.query(`update "user" set "enAttente" = false where id = $1 and role = 'joueur' and "enAttente"`, [id]);
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, "joueur.accepter", id);
  return c.json({ ok: true });
});

// Pour un joueur qui a perdu son accès sans avoir noté de code. Donne accès au compte : identification récente.
app.post("/admin/joueurs/:id/code", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  if (!identificationRecente(moi.connecteLe)) {
    return c.json({ code: "IDENTIFICATION_ANCIENNE", erreur: "Confirme d'abord ton identité." }, 403);
  }
  const id = c.req.param("id");
  const code = await nouveauCodeRecuperation(c.var.pool, id);
  if (!code) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, "joueur.code", id);
  return c.json({ code });
});

// Corriger un pseudo. « updatedAt » ne bouge pas : ce n'est pas une visite du joueur.
app.patch("/admin/joueurs/:id", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const corps = (await c.req.json().catch(() => null)) as { pseudo?: unknown } | null;
  const pseudo = typeof corps?.pseudo === "string" ? normaliserPseudo(corps.pseudo) : null;
  if (!pseudo) return c.json({ erreur: "Pseudo : 2 à 20 lettres ou chiffres." }, 400);
  const id = c.req.param("id");
  const resultat = await c.var.pool.query(`update "user" set name = $2 where id = $1 and role = 'joueur'`, [id, pseudo]);
  if (resultat.rowCount !== 1) return c.json({ erreur: "Introuvable." }, 404);
  await journaliser(c.var.pool, moi.id, "joueur.renommer", id);
  return c.json({ ok: true });
});

// Attribuer ou changer le groupe d'un joueur.
app.patch("/admin/joueurs/:id/groupe", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const corps = (await c.req.json().catch(() => null)) as { invitation?: unknown } | null;
  const invitation = corps?.invitation;
  if (typeof invitation !== "string" || !ID.test(invitation)) return c.json({ erreur: "Groupe inconnu." }, 400);
  const id = c.req.param("id");
  await transaction(c.var.pool, async (db) => {
    const { rows } = await db.query(`select "invitationId" as ancien from "user" where id = $1 and role = 'joueur' for update`, [id]);
    if (!rows[0]) throw new Refus("Introuvable.", 404);
    const ancien: string | null = rows[0].ancien;
    if (ancien === invitation) return;
    // La place suit le joueur. Sans groupe noté, elle a déjà été comptée à son entrée : rien à ajouter.
    if (ancien) await db.query(`update invitations set utilisations = greatest(utilisations - 1, 0) where id = $1`, [ancien]);
    const cible = await db.query(
      ancien
        ? `update invitations set utilisations = utilisations + 1 where id = $1 and not revoquee and utilisations < max_utilisations`
        : `select 1 from invitations where id = $1 and not revoquee`,
      [invitation],
    );
    if (!cible.rowCount) throw new Refus("Ce groupe est complet ou désactivé.", 409);
    await db.query(`update "user" set "invitationId" = $2 where id = $1`, [id, invitation]);
  });
  await journaliser(c.var.pool, moi.id, "joueur.groupe", id);
  return c.json({ ok: true });
});

// Définitif : sessions, parties, défis et points partent avec le compte (« on delete cascade »).
// Refuser une arrivée en attente passe aussi par ici : il n'y a encore rien à perdre.
app.delete("/admin/joueurs/:id", async (c) => {
  const moi = await responsable(c.var.auth, c.req.raw.headers);
  if (!moi) return c.json({ erreur: "Accès refusé." }, 403);
  const id = c.req.param("id");
  const recente = identificationRecente(moi.connecteLe);
  const efface = await transaction(c.var.pool, async (db) => {
    const { rows } = await db.query(`select "enAttente", "invitationId" from "user" where id = $1 and role = 'joueur' for update`, [id]);
    if (!rows[0]) return "introuvable";
    if (!rows[0].enAttente && !recente) return "ancienne";
    await db.query(`delete from "user" where id = $1`, [id]);
    // La place sur le lien du groupe est libérée.
    await db.query(`update invitations set utilisations = greatest(utilisations - 1, 0) where id = $1`, [rows[0].invitationId]);
    return "fait";
  });
  if (efface === "introuvable") return c.json({ erreur: "Introuvable." }, 404);
  if (efface === "ancienne") return c.json({ code: "IDENTIFICATION_ANCIENNE", erreur: "Confirme d'abord ton identité." }, 403);
  // Le journal garde l'identifiant, jamais le pseudo du compte effacé.
  await journaliser(c.var.pool, moi.id, "joueur.supprimer", id);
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
