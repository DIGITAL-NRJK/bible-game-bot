import { Hono, type Context } from "hono";
import { Pool } from "pg";
import { creerAuth } from "./auth";
import type { Env } from "./env";
import { niveauValide, Refus } from "./jeu";

type Liaisons = { Bindings: Env; Variables: { pool: Pool; auth: ReturnType<typeof creerAuth>; moi: string } };

// Sans les caractères qui se confondent (I, O, 0, 1) : le code se dicte. 32 caractères, pour un tirage sans biais.
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE = new RegExp(`^[${ALPHABET}]{6}$`);
const nouveauCode = () => [...crypto.getRandomValues(new Uint8Array(6))].map((n) => ALPHABET.charAt(n & 31)).join("");

interface Joueur {
  id: string;
  pseudo: string;
}

function appeler(env: Env, code: string, chemin: string, joueur: Joueur & { code?: string; niveau?: number }, entetes?: Headers) {
  const partie = env.PLATEAU!;
  const requete = new Request(`https://plateau${chemin}`, { headers: entetes });
  requete.headers.set("x-joueur", encodeURIComponent(JSON.stringify(joueur)));
  return partie.get(partie.idFromName(code)).fetch(requete);
}

// La réponse d'un Durable Object a des en-têtes figés : on la copie pour ajouter ceux de sécurité.
const copie = async (reponse: Promise<Response>) => {
  const r = await reponse;
  return new Response(r.body, r);
};

function codeDe(c: Context): string {
  const code = (c.req.param("code") ?? "").toUpperCase();
  if (!CODE.test(code)) throw new Refus("Partie introuvable.", 404);
  return code;
}

// Créer et rejoindre : montées sous /jeu, qui exige déjà un joueur connecté.
export const plateau = new Hono<Liaisons>();

async function moi(c: Context<Liaisons>): Promise<Joueur> {
  const { rows } = await c.var.pool.query(`select id, name as pseudo from "user" where id = $1`, [c.var.moi]);
  return rows[0];
}

async function niveau(c: Context<Liaisons>) {
  return niveauValide(((await c.req.json().catch(() => null)) as { niveau?: unknown } | null)?.niveau);
}

plateau.post("/", async (c) => {
  const code = nouveauCode();
  return copie(appeler(c.env, code, "/creer", { ...(await moi(c)), code, niveau: await niveau(c) }));
});

plateau.post("/:code/rejoindre", async (c) => {
  // Freine la recherche de codes au hasard.
  if (c.env.LIMITE_CODE && !(await c.env.LIMITE_CODE.limit({ key: `plateau:${c.var.moi}` })).success) {
    throw new Refus("Trop d'essais. Réessaie dans une minute.", 409);
  }
  const code = codeDe(c);
  return copie(appeler(c.env, code, "/rejoindre", { ...(await moi(c)), niveau: await niveau(c) }));
});

export async function connecterPlateau(c: Context) {
  const env = c.env as Env;
  // Un navigateur envoie les cookies même depuis un autre site : l'origine est vérifiée ici.
  if (c.req.header("origin") !== new URL(env.APP_URL).origin) return c.json({ erreur: "Origine refusée." }, 403);
  if (c.req.header("upgrade")?.toLowerCase() !== "websocket") return c.json({ erreur: "Connexion en direct attendue." }, 400);
  const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
  try {
    const session = await creerAuth(env, pool).api.getSession({ headers: c.req.raw.headers });
    if (!session) return c.json({ erreur: "Connecte-toi d'abord." }, 401);
    if (session.user.enAttente) return c.json({ erreur: "Un responsable doit d'abord accepter ton arrivée." }, 403);
    const code = (c.req.param("code") ?? "").toUpperCase();
    if (!CODE.test(code)) return c.json({ erreur: "Partie introuvable." }, 404);
    return await appeler(env, code, "/ws", { id: session.user.id, pseudo: session.user.name }, new Headers({ upgrade: "websocket" }));
  } finally {
    c.executionCtx.waitUntil(pool.end());
  }
}
