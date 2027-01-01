// Tests de bout en bout de l'API sur une vraie base PostgreSQL jetable.
// DATABASE_URL_TEST=postgres://... npm test -w @quiz/api
import { createHmac } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";
import { hacher, normaliserCode } from "../src/codes";
import { purger } from "../src/purge";

const url = process.env.DATABASE_URL_TEST;
const ORIGINE = "http://localhost:8787";
const env = { APP_URL: ORIGINE, DATABASE_URL: url!, BETTER_AUTH_SECRET: "k9Qm2vX7pLr4tYw8bNc3dFg6hJs1zAe5", ADMIN_SETUP_TOKEN: "t".repeat(40) };

const attentes: Promise<unknown>[] = [];
const contexte = { waitUntil: (p: Promise<unknown>) => void attentes.push(p), passThroughOnException() {}, props: {} };
const appeler = (chemin: string, init: RequestInit & { headers?: Record<string, string> } = {}) =>
  app.fetch(new Request(ORIGINE + chemin, { ...init, headers: { origin: ORIGINE, ...init.headers } }), env, contexte as never);

const entrer = (code: string, pseudo = "Élie", accord = "oui") =>
  appeler("/api/auth/sign-in/anonymous", {
    method: "POST",
    headers: { "content-type": "application/json", "x-code-invitation": code, "x-pseudo": encodeURIComponent(pseudo), "x-accord": accord },
    body: "{}",
  });
const cookie = (r: Response) => r.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ");

describe.skipIf(!url)("API", () => {
  const pool = new Pool({ connectionString: url });
  const code = "ABCDE-FGHJK";

  beforeAll(async () => {
    await pool.query(`delete from invitations; delete from "user"`);
    await pool.query(
      `insert into invitations (code_hash, libelle, max_utilisations, expire_le) values ($1, 'test', 1, now() + interval '1 day')`,
      [await hacher(normaliserCode(code))],
    );
  });
  afterAll(async () => {
    await Promise.all(attentes);
    await pool.end();
  });

  it("refuse l'entrée sans code valide ou avec un pseudo interdit", async () => {
    expect((await entrer("ZZZZZ-ZZZZZ")).status).toBe(403);
    expect((await entrer(code, "<script>")).status).toBe(400);
  });

  it("laisse entrer un jeune avec le code, dans la limite des places", async () => {
    // Sans accord : refusé, et la place du lien n'est pas consommée.
    expect((await entrer(code, "Élie", "non")).status).toBe(400);
    const r = await entrer("abcde fghjk");
    expect(r.status).toBe(200);
    const moi = await appeler("/api/auth/get-session", { headers: { cookie: cookie(r) } });
    expect(await moi.json()).toMatchObject({ user: { name: "Élie", role: "joueur" } });
    expect((await entrer(code)).status).toBe(403);

    // Un joueur n'accède pas à l'administration et ne peut pas changer son rôle.
    expect((await appeler("/api/admin/invitations", { headers: { cookie: cookie(r) } })).status).toBe(403);
    const promotion = await appeler("/api/auth/update-user", {
      method: "POST", headers: { cookie: cookie(r), "content-type": "application/json" }, body: JSON.stringify({ role: "admin" }),
    });
    expect(promotion.status).toBe(404);
  });

  it("refuse les écritures venant d'un autre site", async () => {
    const r = await appeler("/api/auth/sign-in/anonymous", { method: "POST", headers: { origin: "https://ailleurs.example" } });
    expect(r.status).toBe(403);
  });

  it("n'ouvre aucune autre porte d'inscription", async () => {
    const r = await appeler("/api/auth/sign-up/email", {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "a@b.fr", password: "motdepasse123", name: "X" }),
    });
    expect(r.ok).toBe(false);
    const sansJeton = await appeler("/api/auth/passkey/generate-register-options?context=faux");
    expect(sansJeton.status).toBe(403);
    expect((await pool.query(`select count(*)::int as n from "user"`)).rows[0].n).toBe(1);
  });

  it("applique la limite de débit", async () => {
    const r = await app.fetch(new Request(ORIGINE + "/api/sante"), { ...env, LIMITE_AUTH: { limit: async () => ({ success: false }) } }, contexte as never);
    expect(r.status).toBe(429);
  });

  it("gère un lien durable par groupe : créer, plafonner, remplacer", async () => {
    await pool.query(`insert into "user" (id, name, email, "emailVerified", role) values ('adm', 'Admin', 'a@admin.invalid', false, 'admin')`);
    await pool.query(`insert into session (id, token, "userId", "expiresAt", "updatedAt") values ('s', 'jeton-test', 'adm', now() + interval '1 day', now())`);
    const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update("jeton-test").digest("base64");
    const admin = { cookie: `better-auth.session_token=${encodeURIComponent(`jeton-test.${signature}`)}`, "content-type": "application/json" };
    const envoyer = (chemin: string, method: string, corps?: unknown) =>
      appeler(`/api/admin/invitations${chemin}`, { method, headers: admin, body: corps ? JSON.stringify(corps) : undefined });

    const cree = (await (await envoyer("", "POST", { libelle: "Jeunes", places: 1 })).json()) as { id: string; code: string; lien: string };
    expect(cree.lien).toBe(`${ORIGINE}/#code=${cree.code}`);
    const liste = (await (await envoyer("", "GET")).json()) as { id: string; lien: string }[];
    expect(liste.find((i) => i.id === cree.id)?.lien).toBe(cree.lien);
    const enBase = await pool.query(`select code_chiffre from invitations where id = $1`, [cree.id]);
    expect(enBase.rows[0].code_chiffre).not.toContain(cree.code);

    expect((await entrer(cree.code, "Marc")).status).toBe(200);
    expect((await entrer(cree.code, "Luc")).status).toBe(403);
    expect((await envoyer(`/${cree.id}`, "PATCH", { places: 2 })).status).toBe(200);
    expect((await entrer(cree.code, "Luc")).status).toBe(200);
    expect((await envoyer(`/${cree.id}`, "PATCH", { places: 1 })).status).toBe(409);

    const neuf = (await (await envoyer(`/${cree.id}/remplacer`, "POST")).json()) as { code: string };
    await envoyer(`/${cree.id}`, "PATCH", { places: 5 });
    expect((await entrer(cree.code, "Paul")).status).toBe(403);
    expect((await entrer(neuf.code, "Paul")).status).toBe(200);
  });

  it("laisse un responsable choisir le thème de fête, lu par tous", async () => {
    await pool.query(`delete from reglages_site`);
    const theme = async () => (await appeler("/api/theme")).json();
    expect(await theme()).toEqual({ fete: "aucun", message: "" });

    const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update("jeton-test").digest("base64");
    const admin = { cookie: `better-auth.session_token=${encodeURIComponent(`jeton-test.${signature}`)}`, "content-type": "application/json" };
    const choisir = (headers: Record<string, string>, fete: string) => appeler("/api/admin/theme", { method: "PUT", headers, body: JSON.stringify({ fete }) });

    expect((await choisir({ "content-type": "application/json" }, "noel")).status).toBe(403);
    expect((await choisir(admin, "halloween")).status).toBe(400);
    expect((await choisir(admin, "nouvel-an")).status).toBe(200);
    expect(await theme()).toEqual({ fete: "nouvel-an", message: "" });
    expect((await choisir(admin, "aucun")).status).toBe(200);
    expect(await theme()).toEqual({ fete: "aucun", message: "" });

    // Annonce et dates : une programmation passe avant le choix à la main.
    const regler = (headers: Record<string, string>, fete: string, corps: unknown) =>
      appeler(`/api/admin/theme/${fete}`, { method: "PUT", headers, body: JSON.stringify(corps) });
    const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toISOString().slice(0, 10);
    const enCours = { message: "  WE d'église  ", debut: jour(-2), fin: jour(2) };
    expect((await regler({ "content-type": "application/json" }, "noel", enCours)).status).toBe(403);
    expect((await regler(admin, "aucun", enCours)).status).toBe(404);
    expect((await regler(admin, "noel", { ...enCours, fin: "" })).status).toBe(400);
    expect((await regler(admin, "noel", { ...enCours, message: "x".repeat(141) })).status).toBe(400);
    expect((await regler(admin, "noel", enCours)).status).toBe(200);
    expect(await theme()).toEqual({ fete: "noel", message: "WE d'église" });
    expect((await regler(admin, "paques", enCours)).status).toBe(409);
    expect((await regler(admin, "noel", { message: "", debut: null, fin: null })).status).toBe(200);
    expect(await theme()).toEqual({ fete: "aucun", message: "" });
  });

  it("protège l'ajout et le retrait des clés d'accès", async () => {
    const connecter = async (id: string, role: string, age: string) => {
      await pool.query(`insert into "user" (id, name, email, "emailVerified", role) values ($1, $1, $1 || '@admin.invalid', false, $2) on conflict (id) do nothing`, [id, role]);
      const jeton = `jeton-${id}-${age.replace(/\W/g, "")}`;
      await pool.query(
        `insert into session (id, token, "userId", "expiresAt", "createdAt", "updatedAt") values ($1, $1, $2, now() + interval '1 day', now() - $3::interval, now())`,
        [jeton, id, age],
      );
      const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(jeton).digest("base64");
      return { cookie: `better-auth.session_token=${encodeURIComponent(`${jeton}.${signature}`)}`, "content-type": "application/json" };
    };
    const options = (headers: Record<string, string>) => appeler("/api/auth/passkey/generate-register-options", { headers });
    const retirer = (headers: Record<string, string>, id: string) =>
      appeler("/api/auth/passkey/delete-passkey", { method: "POST", headers, body: JSON.stringify({ id }) });
    const cle = (id: string) =>
      pool.query(`insert into passkey (id, "publicKey", "userId", "credentialID", counter, "deviceType", "backedUp") values ($1, 'x', 'chef', $1, 0, 'singleDevice', false)`, [id]);

    expect((await options(await connecter("joueur1", "joueur", "0 minutes"))).status).toBe(403);
    const ancienne = await connecter("chef", "admin", "1 day");
    const recente = await connecter("chef", "admin", "0 minutes");
    expect((await options(ancienne)).status).toBe(403);
    expect((await options(recente)).status).toBe(200);

    await cle("cle-1");
    expect((await retirer(recente, "cle-1")).status).toBe(400);
    await cle("cle-2");
    expect((await retirer(ancienne, "cle-2")).status).toBe(403);
    expect((await retirer(recente, "cle-2")).status).toBe(200);
  });

  it("note l'accord et supprime les seuls joueurs inactifs depuis 12 mois", async () => {
    const accord = await pool.query(`select "accordLe" from "user" where name = 'Élie'`);
    expect(accord.rows[0].accordLe).not.toBeNull();

    const ajouter = (id: string, role: string) =>
      pool.query(`insert into "user" (id, name, email, "emailVerified", role, "updatedAt") values ($1, $1, $1 || '@x.invalid', false, $2, now() - interval '13 months')`, [id, role]);
    await ajouter("parti", "joueur");
    await ajouter("revenu", "joueur");
    await ajouter("vieil-admin", "admin");
    await pool.query(`insert into session (id, token, "userId", "expiresAt", "updatedAt") values ('r', 'r', 'revenu', now() + interval '1 day', now())`);

    expect(await purger(pool)).toBe(1);
    const restants = await pool.query(`select id from "user" where id in ('parti', 'revenu', 'vieil-admin') order by id`);
    expect(restants.rows.map((l) => l.id)).toEqual(["revenu", "vieil-admin"]);
  });

  it("laisse un responsable renommer et supprimer un joueur, jamais un responsable", async () => {
    const connecter = async (id: string, role: string, age = "0 minutes") => {
      const jeton = `p-${id}-${age.replace(/\W/g, "")}`;
      await pool.query(`insert into "user" (id, name, email, "emailVerified", role) values ($1, $1, $1 || '@p.invalid', false, $2) on conflict (id) do nothing`, [id, role]);
      await pool.query(
        `insert into session (id, token, "userId", "expiresAt", "createdAt", "updatedAt") values ($1, $1, $2, now() + interval '1 day', now() - $3::interval, now())`,
        [jeton, id, age],
      );
      const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(jeton).digest("base64");
      return { cookie: `better-auth.session_token=${encodeURIComponent(`${jeton}.${signature}`)}`, "content-type": "application/json" };
    };
    const admin = await connecter("resp", "admin");
    const ancien = await connecter("resp", "admin", "1 day");
    const cible = await connecter("cible", "joueur");
    const autre = await connecter("autre", "joueur");
    const envoyer = (headers: Record<string, string>, chemin: string, method = "GET", corps?: unknown) =>
      appeler(`/api/admin/joueurs${chemin}`, { method, headers, body: corps ? JSON.stringify(corps) : undefined });

    expect((await envoyer(cible, "")).status).toBe(403);
    expect((await envoyer(cible, "/autre", "DELETE")).status).toBe(403);
    const liste = (await (await envoyer(admin, "")).json()) as { id: string }[];
    expect(liste.map((j) => j.id)).toContain("cible");
    expect(liste.map((j) => j.id)).not.toContain("resp");

    expect((await envoyer(admin, "/cible", "PATCH", { pseudo: "<b>" })).status).toBe(400);
    expect((await envoyer(admin, "/resp", "PATCH", { pseudo: "Autre nom" })).status).toBe(404);
    expect((await envoyer(admin, "/cible", "PATCH", { pseudo: "  Timothée " })).status).toBe(200);
    expect((await pool.query(`select name from "user" where id = 'cible'`)).rows[0].name).toBe("Timothée");

    // Un défi commencé entre les deux disparaît avec le compte, l'autre joueur reste.
    await pool.query(`insert into defis (createur_id, adversaire_id, theme, niveau, expire_le) values ('autre', 'cible', 'tout', 1, now() + interval '1 day')`);
    const refus = await envoyer(ancien, "/cible", "DELETE");
    expect(refus.status).toBe(403);
    expect(await refus.json()).toMatchObject({ code: "IDENTIFICATION_ANCIENNE" });
    expect((await envoyer(admin, "/resp", "DELETE")).status).toBe(404);
    expect((await envoyer(admin, "/cible", "DELETE")).status).toBe(200);

    expect((await pool.query(`select count(*)::int as n from defis where createur_id = 'autre'`)).rows[0].n).toBe(0);
    expect((await pool.query(`select id from "user" where id in ('cible', 'autre', 'resp') order by id`)).rows.map((l) => l.id)).toEqual(["autre", "resp"]);
    expect(await (await appeler("/api/auth/get-session", { headers: cible })).json()).toBeNull();
  });

  it("fait attendre les nouveaux d'un lien à valider, sans toucher aux inscrits", async () => {
    const jeton = "v-chef";
    await pool.query(`insert into "user" (id, name, email, "emailVerified", role) values ('v-chef', 'Chef', 'v@p.invalid', false, 'admin')`);
    await pool.query(`insert into session (id, token, "userId", "expiresAt", "updatedAt") values ($1, $1, 'v-chef', now() + interval '1 day', now())`, [jeton]);
    const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(jeton).digest("base64");
    const admin = { cookie: `better-auth.session_token=${encodeURIComponent(`${jeton}.${signature}`)}`, "content-type": "application/json" };
    const gerer = (chemin: string, method = "GET", corps?: unknown) =>
      appeler(`/api/admin${chemin}`, { method, headers: admin, body: corps ? JSON.stringify(corps) : undefined });
    const jeu = (r: Response, chemin: string, method = "GET") => appeler(`/api/jeu${chemin}`, { method, headers: { cookie: cookie(r) } });

    const lien = (await (await gerer("/invitations", "POST", { libelle: "Ados", places: 5 })).json()) as { id: string; code: string };
    const inscrit = await entrer(lien.code, "Ruth");
    expect((await jeu(inscrit, "/membres")).status).toBe(200);
    expect((await gerer(`/invitations/${lien.id}/validation`, "PATCH", { active: true })).status).toBe(200);

    const nouveau = await entrer(lien.code, "Inconnu");
    expect(nouveau.status).toBe(200);
    expect((await jeu(nouveau, "/themes")).status).toBe(403);
    expect((await jeu(nouveau, "/recuperation", "POST")).status).toBe(403);
    expect((await jeu(inscrit, "/themes")).status).toBe(200);
    const membres = (await (await jeu(inscrit, "/membres")).json()) as { pseudo: string }[];
    expect(membres.map((m) => m.pseudo)).not.toContain("Inconnu");

    const liste = (await (await gerer("/joueurs")).json()) as { id: string; pseudo: string; groupe: string; en_attente: boolean }[];
    expect(liste[0]).toMatchObject({ pseudo: "Inconnu", groupe: "Ados", en_attente: true });
    expect((await gerer(`/joueurs/${liste[0]!.id}/accepter`, "POST")).status).toBe(200);
    expect((await jeu(nouveau, "/themes")).status).toBe(200);

    // Changer de groupe déplace la place ; un joueur sans groupe noté n'en ajoute pas.
    const autre = (await (await gerer("/invitations", "POST", { libelle: "Adultes", places: 1 })).json()) as { id: string };
    const utilisees = async (id: string) => (await pool.query(`select utilisations from invitations where id = $1`, [id])).rows[0].utilisations;
    const deplacer = (joueur: string, invitation: string) => gerer(`/joueurs/${joueur}/groupe`, "PATCH", { invitation });
    const ruth = liste.find((j) => j.pseudo === "Ruth")!.id;
    expect((await deplacer(ruth, autre.id)).status).toBe(200);
    expect([await utilisees(lien.id), await utilisees(autre.id)]).toEqual([1, 1]);
    expect((await deplacer(liste[0]!.id, autre.id)).status).toBe(409);
    expect(await utilisees(lien.id)).toBe(1);
    expect((await deplacer(ruth, lien.id)).status).toBe(200);
    await pool.query(`update "user" set "invitationId" = null where id = $1`, [ruth]);
    expect((await deplacer(ruth, lien.id)).status).toBe(200);
    expect(await utilisees(lien.id)).toBe(2);

    // Supprimer libère la place sur le lien.
    const places = async () => (await pool.query(`select utilisations from invitations where id = $1`, [lien.id])).rows[0].utilisations;
    expect(await places()).toBe(2);
    expect((await gerer(`/joueurs/${liste[0]!.id}`, "DELETE")).status).toBe(200);
    expect(await places()).toBe(1);
  });

  it("rend son compte au joueur avec son code, une seule fois", async () => {
    const pseudo = "Ruth";
    const { rows } = await pool.query(`select id from "user" where name = $1`, [pseudo]);
    await pool.query(`insert into session (id, token, "userId", "expiresAt", "updatedAt") values ('ancien-tel', 'ancien-tel', $1, now() + interval '1 day', now())`, [rows[0].id]);
    const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update("ancien-tel").digest("base64");
    const ancien = { cookie: `better-auth.session_token=${encodeURIComponent(`ancien-tel.${signature}`)}` };

    const { code } = (await (await appeler("/api/jeu/recuperation", { method: "POST", headers: ancien })).json()) as { code: string };
    expect(code).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect((await pool.query(`select "codeRecuperation" from "user" where id = $1`, [rows[0].id])).rows[0].codeRecuperation).not.toContain(code);

    const retrouver = (saisie: string) =>
      appeler("/api/auth/sign-in/recuperation", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code: saisie }) });
    expect((await retrouver("AAAA-AAAA-AAAA")).status).toBe(403);
    const r = await retrouver(code.toLowerCase());
    expect(r.status).toBe(200);
    expect(((await r.json()) as { code: string }).code).not.toBe(code);
    const moi = await appeler("/api/auth/get-session", { headers: { cookie: cookie(r) } });
    const vu = await moi.json();
    expect(vu).toMatchObject({ user: { id: rows[0].id, name: pseudo } });
    expect(JSON.stringify(vu)).not.toContain("codeRecuperation");
    // L'ancien appareil est déconnecté et le code utilisé ne vaut plus rien.
    expect(await (await appeler("/api/auth/get-session", { headers: ancien })).json()).toBeNull();
    expect((await retrouver(code)).status).toBe(403);
  });
});
