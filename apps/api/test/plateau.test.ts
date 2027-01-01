// La partie en direct (Durable Object simulé) et le tirage des énigmes sur la base jetable.
import { Pool } from "pg";
import { afterAll, describe, expect, it } from "vitest";
import type { Enigme } from "@quiz/game";
import { app } from "../src/app";
import { enigmeDepuis, LIVRES, livresARanger, tirerEnigme } from "../src/enigmes";
import { PartiePlateau, type Contexte } from "../src/partie-do";

const ORIGINE = "http://localhost:8787";
const url = process.env.DATABASE_URL_TEST;

function faux() {
  const stock = new Map<string, unknown>();
  const prises: any[] = [];
  const ctx: Contexte = {
    storage: {
      get: async <T>(cle: string) => structuredClone(stock.get(cle)) as T | undefined,
      put: async (cle, v) => void stock.set(cle, structuredClone(v)),
      deleteAll: async () => stock.clear(),
      setAlarm: async () => {},
    },
    acceptWebSocket: (p) => void prises.push(p),
    getWebSockets: () => prises,
  };
  const prise = (id: string) => {
    const recus: any[] = [];
    const p = { recus, send: (m: string) => void recus.push(JSON.parse(m)), close() {}, deserializeAttachment: () => ({ id }) };
    prises.push(p);
    return p;
  };
  return { ctx, prise, stock };
}

const interne = (chemin: string, id: string) =>
  new Request(`https://plateau${chemin}`, { headers: { "x-joueur": encodeURIComponent(JSON.stringify({ id, pseudo: id, niveau: 1, code: "ABCDEF" })) } });

describe("partie de plateau", () => {
  it("joue un tour sans jamais envoyer la solution, et refuse les intrus", async () => {
    const { ctx, prise } = faux();
    const enigme: Enigme = { cle: "q", genre: "devinette", enonce: "Qui suis-je ?", indices: ["a"], reference: null, solution: "SECRET" };
    const partie = new PartiePlateau(ctx, {} as never, async () => enigme);
    expect((await partie.fetch(interne("/creer", "anne"))).status).toBe(201);
    expect((await partie.fetch(interne("/creer", "anne"))).status).toBe(409);
    expect((await partie.fetch(interne("/rejoindre", "boaz"))).status).toBe(200);
    expect((await partie.fetch(interne("/ws", "intrus"))).status).toBe(403);
    const anne = prise("anne");
    const boaz = prise("boaz");
    const envoyer = (p: typeof anne, m: object) => partie.webSocketMessage(p, JSON.stringify(m));

    await envoyer(boaz, { action: "demarrer" });
    expect(boaz.recus.at(-1).erreur).toBe("Seul le créateur lance la partie.");
    await envoyer(anne, { action: "demarrer" });
    // Deux lancers simultanés : un seul compte.
    await Promise.all([envoyer(anne, { action: "lancer" }), envoyer(anne, { action: "lancer" })]);
    expect(anne.recus.filter((r) => r.erreur)).toHaveLength(anne.recus.at(-1).erreur ? 1 : 0);
    const vue = boaz.recus.at(-1).vue;
    if (vue.phase === "question") expect(JSON.stringify(boaz.recus)).not.toContain("SECRET");
    await partie.webSocketMessage(anne, "pas du json");
  });

  it("refuse une connexion venue d'un autre site", async () => {
    const r = await app.fetch(new Request(`${ORIGINE}/api/plateau/ABCDEF/ws`, { headers: { origin: "https://ailleurs.example", upgrade: "websocket" } }), {
      APP_URL: ORIGINE,
    } as never);
    expect(r.status).toBe(403);
  });
});

describe("énigmes", () => {
  it("mélange des livres et garde l'ordre de la Bible comme solution", () => {
    expect(LIVRES).toHaveLength(66);
    for (const niveau of [1, 2, 3]) {
      const e = livresARanger(niveau);
      const solution = JSON.parse(e.solution) as string[];
      expect(solution).toHaveLength(niveau + 3);
      expect([...e.choix!].sort()).toEqual([...solution].sort());
      expect(e.choix).not.toEqual(solution);
      expect(solution.map((l) => LIVRES.indexOf(l))).toEqual(solution.map((l) => LIVRES.indexOf(l)).sort((a, b) => a - b));
    }
  });

  it("demande le verset entier en difficile", () => {
    const q = { id: "1", type_jeu: "memorisation", contenu: "Jésus pleura.", options: ["Jésus ___."], reponse_correcte: "pleura", reference_biblique: "Jean 11:35" };
    expect(enigmeDepuis(q, 1)).toMatchObject({ genre: "trous", solution: "pleura" });
    expect(enigmeDepuis(q, 3)).toMatchObject({ genre: "verset", solution: "Jésus pleura.", enonce: "Écris de mémoire : Jean 11:35" });
  });

  describe.skipIf(!url)("sur la base", () => {
    const pool = new Pool({ connectionString: url });
    afterAll(() => pool.end());

    it("réserve les questions du Boss à leur thème et remplace un format vide par un QCM", async () => {
      await pool.query(`delete from questions`);
      const ajouter = (contenu: string, slug: string) =>
        pool.query(
          `insert into questions (type_jeu, contenu, options, reponse_correcte, difficulte, categorie_id, statut)
           select 'qcm', $1, '["oui","non"]', 'oui', 1, id, 'publie' from categories where slug = $2`,
          [contenu, slug],
        );
      await ajouter("Bible", "evangiles");
      await ajouter("Concile", "histoire-eglise");
      for (let i = 0; i < 5; i++) {
        expect((await tirerEnigme(pool, { defi: "qui_a_dit", theme: null, niveau: 1 }, []))?.enonce).toBe("Bible");
        expect((await tirerEnigme(pool, { defi: "qcm", theme: "histoire-eglise", niveau: 2 }, []))?.enonce).toBe("Concile");
      }
    });
  });
});
