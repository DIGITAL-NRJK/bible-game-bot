import { passkey } from "@better-auth/passkey";
import { normaliserPseudo } from "@quiz/game";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware, getSessionFromCtx } from "better-auth/api";
import { anonymous } from "better-auth/plugins";
import type { Pool } from "pg";
import { hacher, normaliserCode } from "./codes";
import type { Env } from "./env";
import { recuperation } from "./recuperation";

function lirePseudo(entetes: Headers | undefined): string | null {
  try {
    return normaliserPseudo(decodeURIComponent(entetes?.get("x-pseudo") ?? ""));
  } catch {
    return null;
  }
}

/** Consomme une place d'invitation en une seule requête, sans course possible. */
async function consommerInvitation(pool: Pool, code: string): Promise<boolean> {
  const resultat = await pool.query(
    `update invitations set utilisations = utilisations + 1
     where code_hash = $1 and not revoquee and (expire_le is null or expire_le > now()) and utilisations < max_utilisations`,
    [await hacher(code)],
  );
  return resultat.rowCount === 1;
}

async function adminExiste(pool: Pool): Promise<boolean> {
  const resultat = await pool.query(`select 1 from "user" where role = 'admin' limit 1`);
  return resultat.rowCount !== 0;
}

// Toucher aux clés d'accès ou supprimer un compte demande une identification récente : une session volée ne suffit pas.
const FRAICHEUR_MS = 10 * 60 * 1000;
export const identificationRecente = (connecteLe: Date | string) => Date.now() - new Date(connecteLe).getTime() <= FRAICHEUR_MS;

export function creerAuth(env: Env, pool: Pool) {
  const url = new URL(env.APP_URL);

  async function exigerAmorcage(jeton: string | null | undefined) {
    const attendu = env.ADMIN_SETUP_TOKEN;
    const valide = attendu && attendu.length >= 32 && jeton && (await hacher(jeton)) === (await hacher(attendu));
    if (!valide || (await adminExiste(pool))) {
      throw new APIError("FORBIDDEN", { message: "Création d'administrateur refusée." });
    }
  }

  const noterVisite = (userId: string) => pool.query(`update "user" set "updatedAt" = now() where id = $1`, [userId]);

  return betterAuth({
    appName: "Quiz biblique",
    baseURL: env.APP_URL,
    basePath: "/api/auth",
    secret: env.BETTER_AUTH_SECRET,
    database: pool,
    trustedOrigins: [url.origin],
    // Longue session : un jeune qui revient ne reprend pas une place sur le lien.
    session: { expiresIn: 60 * 60 * 24 * 180, updateAge: 60 * 60 * 24 },
    user: {
      additionalFields: {
        role: { type: "string", required: true, defaultValue: "joueur", input: false },
        accordLe: { type: "date", required: false, input: false },
        invitationId: { type: "string", required: false, input: false },
        enAttente: { type: "boolean", required: false, defaultValue: false, input: false },
      },
    },
    databaseHooks: {
      user: {
        // Le seul compte anonyme est celui d'un joueur qui vient de cocher la case.
        create: {
          before: async (user, ctx) => {
            if (!("isAnonymous" in user && user.isAnonymous)) return { data: user };
            // Le lien utilisé donne le groupe, et dit si un responsable doit accepter l'arrivée.
            const code = normaliserCode(ctx?.headers?.get("x-code-invitation") ?? "");
            const { rows } = await pool.query(`select id, validation from invitations where code_hash = $1`, [await hacher(code)]);
            return { data: { ...user, accordLe: new Date(), invitationId: rows[0]?.id ?? null, enAttente: rows[0]?.validation ?? false } };
          },
        },
      },
      // « updatedAt » sert de date de dernière connexion pour la suppression après 12 mois.
      session: {
        create: { after: async (session) => void (await noterVisite(session.userId)) },
        update: { after: async (session) => void (await noterVisite(session.userId)) },
      },
    },
    // Le pseudo n'est fixé qu'à l'entrée, après validation.
    disabledPaths: ["/update-user"],
    // La limite de débit est faite par Cloudflare : la mémoire d'un Worker n'est pas partagée.
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: url.protocol === "https:", ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        const ajout = ctx.path === "/passkey/generate-register-options" || ctx.path === "/passkey/verify-registration";
        const retrait = ctx.path === "/passkey/delete-passkey";
        if (ajout || retrait) {
          const session = await getSessionFromCtx(ctx);
          // Sans session, seul l'amorçage du premier administrateur est possible (voir plus bas).
          if (!session) return;
          if (session.user.role !== "admin") {
            throw new APIError("FORBIDDEN", { message: "Réservé à l'administrateur." });
          }
          if (!identificationRecente(session.session.createdAt)) {
            throw new APIError("FORBIDDEN", { code: "IDENTIFICATION_ANCIENNE", message: "Confirme d'abord ton identité." });
          }
          if (retrait) {
            const { rows } = await pool.query(`select count(*)::int as n from passkey where "userId" = $1`, [session.user.id]);
            if (rows[0].n <= 1) throw new APIError("BAD_REQUEST", { message: "Impossible de retirer ta dernière clé." });
          }
          return;
        }
        if (ctx.path !== "/sign-in/anonymous") return;
        if (!lirePseudo(ctx.headers)) {
          throw new APIError("BAD_REQUEST", { message: "Pseudo : 2 à 20 lettres ou chiffres." });
        }
        // Vérifié avant le code : un oubli ne doit pas consommer une place.
        if (ctx.headers?.get("x-accord") !== "oui") {
          throw new APIError("BAD_REQUEST", { message: "Coche la case d'accord pour entrer." });
        }
        const code = normaliserCode(ctx.headers?.get("x-code-invitation") ?? "");
        if (!code || !(await consommerInvitation(pool, code))) {
          throw new APIError("FORBIDDEN", { message: "Code d'invitation invalide ou expiré." });
        }
      }),
    },
    plugins: [
      recuperation(pool),
      anonymous({ generateName: (ctx) => lirePseudo(ctx.headers)!, disableDeleteAnonymousUser: true }),
      passkey({
        rpID: url.hostname,
        rpName: "Quiz biblique",
        origin: url.origin,
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        registration: {
          // Seul cas sans session : la création du tout premier administrateur.
          requireSession: false,
          resolveUser: async ({ context }) => {
            await exigerAmorcage(context);
            return { id: crypto.randomUUID(), name: "Administrateur" };
          },
          afterVerification: async ({ ctx, user, context }) => {
            if (await ctx.context.internalAdapter.findUserById(user.id)) return;
            await exigerAmorcage(context);
            const admin = await ctx.context.internalAdapter.createUser(
              { name: user.name, email: `${user.id}@admin.invalid`, emailVerified: false, role: "admin" },
              { method: "passkey" },
            );
            return { userId: admin.id };
          },
        },
      }),
    ],
  });
}
