// Quiz solo, défis et classements, sur la même base jetable que api.test.ts.
import { createHmac } from "node:crypto";
import { Pool } from "pg";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { app } from "../src/app";

const url = process.env.DATABASE_URL_TEST;
const ORIGINE = "http://localhost:8787";
const env = { APP_URL: ORIGINE, DATABASE_URL: url!, BETTER_AUTH_SECRET: "k9Qm2vX7pLr4tYw8bNc3dFg6hJs1zAe5" };
const attentes: Promise<unknown>[] = [];
const contexte = { waitUntil: (p: Promise<unknown>) => void attentes.push(p), passThroughOnException() {}, props: {} };

describe.skipIf(!url)("quiz, défis et classements", () => {
  const pool = new Pool({ connectionString: url });
  const cookies: Record<string, string> = {};

  async function appeler<T = any>(qui: string | null, methode: string, chemin: string, corps?: unknown) {
    const r = await app.fetch(
      new Request(`${ORIGINE}/api/jeu${chemin}`, {
        method: methode,
        headers: { origin: ORIGINE, "content-type": "application/json", ...(qui ? { cookie: cookies[qui]! } : {}) },
        body: corps ? JSON.stringify(corps) : undefined,
      }),
      env,
      contexte as never,
    );
    return { statut: r.status, corps: (await r.json()) as T };
  }

  beforeAll(async () => {
    await pool.query(`delete from defis; delete from parties; delete from points_classement; delete from questions; delete from "user"`);
    for (const id of ["anne", "boaz", "caleb"]) {
      await pool.query(`insert into "user" (id, name, email, "emailVerified", role) values ($1, $1, $1 || '@j.invalid', false, 'joueur')`, [id]);
      await pool.query(`insert into session (id, token, "userId", "expiresAt", "updatedAt") values ($1, $1, $2, now() + interval '1 day', now())`, [`j-${id}`, id]);
      const signature = createHmac("sha256", env.BETTER_AUTH_SECRET).update(`j-${id}`).digest("base64");
      cookies[id] = `better-auth.session_token=${encodeURIComponent(`j-${id}.${signature}`)}`;
    }
    for (let i = 0; i < 3; i++) {
      await pool.query(
        `insert into questions (type_jeu, contenu, options, reponse_correcte, difficulte, categorie_id, statut)
         select 'qcm', $1, '["oui","non"]', 'oui', 1, id, 'publie' from categories where slug = 'evangiles'`,
        [`Question ${i}`],
      );
    }
  });
  afterAll(async () => {
    await Promise.all(attentes);
    await pool.end();
  });

  async function jouer(qui: string, partie: string, reponse: string) {
    for (;;) {
      const q = (await appeler(qui, "POST", `/parties/${partie}/question`)).corps;
      if (q.fini) return q;
      await appeler(qui, "POST", `/parties/${partie}/reponse`, { position: q.position, reponse });
    }
  }

  it("refuse tout sans connexion", async () => {
    expect((await appeler(null, "GET", "/classement")).statut).toBe(401);
    expect((await appeler(null, "POST", "/parties", { theme: "tout", niveau: 1 })).statut).toBe(401);
  });

  it("sert les questions sans la réponse et ne compte qu'une réponse", async () => {
    const { corps } = await appeler("anne", "POST", "/parties", { theme: "nouveau", niveau: 1 });
    const q = await appeler("anne", "POST", `/parties/${corps.id}/question`);
    expect(JSON.stringify(q.corps)).not.toContain("reponse_correcte");
    expect(q.corps.total).toBe(3);
    // La partie d'un autre est introuvable.
    expect((await appeler("boaz", "POST", `/parties/${corps.id}/question`)).statut).toBe(404);
    const deux = await Promise.all([0, 1].map(() => appeler("anne", "POST", `/parties/${corps.id}/reponse`, { position: 0, reponse: "oui" })));
    expect(deux.map((r) => r.statut).sort()).toEqual([200, 409]);
    await jouer("anne", corps.id, "oui");
    const rangs = (await appeler("anne", "GET", "/classement?theme=evangiles")).corps;
    expect(rangs).toEqual([{ pseudo: "anne", points: 60, rang: 1, moi: true }]);
  });

  it("ne tire au sort que des combinaisons qui remplissent une partie", async () => {
    // Le jeu d'essai n'a jamais dix questions : rien à tirer.
    expect((await appeler("anne", "POST", "/parties", { theme: "hasard" })).statut).toBe(409);
    await pool.query(
      `insert into questions (type_jeu, contenu, options, reponse_correcte, difficulte, categorie_id, statut)
       select 'qcm', 'AUSORT' || n, '["oui","non"]', 'oui', 2, c.id, 'publie' from categories c, generate_series(1, 10) n where c.slug = 'actes'`,
    );
    const { corps } = await appeler("anne", "POST", "/parties", { theme: "hasard" });
    expect(corps.niveau).toBe(2);
    expect(["tout", "nouveau", "actes"]).toContain(corps.theme);
    await pool.query(`delete from questions where contenu like 'AUSORT%'`);
  });

  it("ne redonne pas de points pour une question déjà vue dans le mois", async () => {
    const { corps } = await appeler("anne", "POST", "/parties", { theme: "tout", niveau: 1 });
    expect((await jouer("anne", corps.id, "oui")).bonnes).toBe(3);
    expect((await appeler("anne", "GET", "/classement")).corps[0].points).toBe(60);
  });

  it("refuse une réponse hors délai", async () => {
    const { corps } = await appeler("caleb", "POST", "/parties", { theme: "tout", niveau: 1 });
    await appeler("caleb", "POST", `/parties/${corps.id}/question`);
    await pool.query(`update parties set servie_le = now() - interval '1 minute' where id = $1`, [corps.id]);
    const r = await appeler("caleb", "POST", `/parties/${corps.id}/reponse`, { position: 0, reponse: "oui" });
    expect(r.corps).toMatchObject({ juste: false, a_temps: false, points: 0 });
  });

  it("ne pose pas deux devinettes sur le même personnage dans une partie", async () => {
    for (const indice of ["Ninive", "un grand poisson"]) {
      await pool.query(
        `insert into questions (type_jeu, contenu, options, reponse_correcte, difficulte, statut) values ('qui_suis_je', 'Qui suis-je ?', $1, 'Jonas', 3, 'publie')`,
        [JSON.stringify([indice])],
      );
    }
    const { corps } = await appeler("boaz", "POST", "/parties", { theme: "tout", niveau: 3 });
    expect((await appeler("boaz", "POST", `/parties/${corps.id}/question`)).corps.total).toBe(1);
  });

  it("tire le quiz d'une fête sur les seuls passages qui la racontent, tous niveaux mêlés", async () => {
    expect((await appeler("caleb", "POST", "/parties", { fete: "aucun" })).statut).toBe(400);
    expect((await appeler("caleb", "POST", "/parties", { fete: "noel" })).statut).toBe(409);
    for (const [contenu, reference, niveau] of [["NOEL1", "Luc 2:16", 1], ["NOEL2", "Matthieu 1:23", 3], ["AUTRE", "Luc 23:4", 1]]) {
      await pool.query(
        `insert into questions (type_jeu, contenu, options, reponse_correcte, reference_biblique, difficulte, statut)
         values ('qcm', $1, '["oui","non"]', 'oui', $2, $3, 'publie')`,
        [contenu, reference, niveau],
      );
    }
    const { statut, corps } = await appeler("caleb", "POST", "/parties", { fete: "noel" });
    expect(statut).toBe(201);
    const posees = await pool.query(`select q.contenu from parties p join questions q on q.id = any(p.question_ids) where p.id = $1 order by 1`, [corps.id]);
    expect(posees.rows.map((l) => l.contenu)).toEqual(["NOEL1", "NOEL2"]);
    await pool.query(`delete from questions where contenu in ('NOEL1', 'NOEL2', 'AUTRE')`);
  });

  it("mène un défi : seul le défié accepte, les scores restent cachés jusqu'à la fin", async () => {
    const envoi = await appeler("anne", "POST", "/defis", { adversaire: "boaz", theme: "tout", niveau: 1 });
    expect(envoi.statut).toBe(201);
    const id = envoi.corps.id;
    expect((await appeler("boaz", "POST", "/defis", { adversaire: "anne", theme: "tout", niveau: 1 })).statut).toBe(409);
    expect((await appeler("anne", "POST", `/defis/${id}/accepter`)).statut).toBe(404);
    expect((await appeler("caleb", "POST", `/defis/${id}/accepter`)).statut).toBe(404);
    expect((await appeler("anne", "POST", `/defis/${id}/jouer`)).statut).toBe(404);
    expect((await appeler("boaz", "POST", `/defis/${id}/accepter`)).statut).toBe(200);
    expect((await appeler("caleb", "POST", `/defis/${id}/jouer`)).statut).toBe(404);

    const a = (await appeler("anne", "POST", `/defis/${id}/jouer`)).corps.id;
    expect((await appeler("anne", "POST", `/defis/${id}/jouer`)).corps.id).toBe(a);
    await jouer("anne", a, "oui");
    expect((await appeler("boaz", "GET", "/defis")).corps[0]).toMatchObject({ statut: "accepte", joue: false, ses_points: null });

    const b = (await appeler("boaz", "POST", `/defis/${id}/jouer`)).corps.id;
    await jouer("boaz", b, "non");
    expect((await appeler("boaz", "GET", "/defis")).corps[0]).toMatchObject({ statut: "termine", mes_points: 0 });
    expect((await appeler("anne", "GET", "/defis")).corps[0]).toMatchObject({ statut: "termine", ses_points: 0 });
  });

  it("limite les envois, laisse refuser et respecte les réglages", async () => {
    const d = (await appeler("anne", "POST", "/defis", { adversaire: "caleb", theme: "tout", niveau: 1 })).corps.id;
    expect((await appeler("caleb", "POST", `/defis/${d}/refuser`)).statut).toBe(200);
    expect((await appeler("caleb", "PUT", "/preferences", { recoit_defis: false, dans_classements: false })).statut).toBe(200);
    expect((await appeler("anne", "POST", "/defis", { adversaire: "caleb", theme: "tout", niveau: 1 })).statut).toBe(404);
    expect((await appeler("anne", "GET", "/membres")).corps.map((m: { id: string }) => m.id)).toEqual(["boaz"]);
    expect((await appeler("anne", "GET", "/classement?periode=tout")).corps.map((l: { pseudo: string }) => l.pseudo)).toEqual(["anne"]);
    expect((await appeler("anne", "GET", "/classement?theme=inconnu")).statut).toBe(400);
  });
});
