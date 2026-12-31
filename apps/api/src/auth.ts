import { passkey } from "@better-auth/passkey";
import { normaliserPseudo } from "@quiz/game";
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { anonymous } from "better-auth/plugins";
import type { Pool } from "pg";
import { hacher, normaliserCode } from "./codes";
import type { Env } from "./env";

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

export function creerAuth(env: Env, pool: Pool) {
  const url = new URL(env.APP_URL);

  async function exigerAmorcage(jeton: string | null | undefined) {
    const attendu = env.ADMIN_SETUP_TOKEN;
    const valide = attendu && attendu.length >= 32 && jeton && (await hacher(jeton)) === (await hacher(attendu));
    if (!valide || (await adminExiste(pool))) {
      throw new APIError("FORBIDDEN", { message: "Création d'administrateur refusée." });
    }
  }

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
      },
    },
    // Le pseudo n'est fixé qu'à l'entrée, après validation.
    disabledPaths: ["/update-user"],
    // La limite de débit est faite par Cloudflare : la mémoire d'un Worker n'est pas partagée.
    rateLimit: { enabled: false },
    advanced: { useSecureCookies: url.protocol === "https:", ipAddress: { ipAddressHeaders: ["cf-connecting-ip"] } },
    hooks: {
      before: createAuthMiddleware(async (ctx) => {
        if (ctx.path !== "/sign-in/anonymous") return;
        if (!lirePseudo(ctx.headers)) {
          throw new APIError("BAD_REQUEST", { message: "Pseudo : 2 à 20 lettres ou chiffres." });
        }
        const code = normaliserCode(ctx.headers?.get("x-code-invitation") ?? "");
        if (!code || !(await consommerInvitation(pool, code))) {
          throw new APIError("FORBIDDEN", { message: "Code d'invitation invalide ou expiré." });
        }
      }),
    },
    plugins: [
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
