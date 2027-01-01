import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import type { Pool } from "pg";
import { genererCodeRecuperation, hacher, normaliserCode } from "./codes";

const empreinte = (code: string) => hacher(`recuperation:${normaliserCode(code)}`);

/** Remplace le code du joueur. Le code n'est montré qu'à cet instant : la base n'en garde que l'empreinte. */
export async function nouveauCodeRecuperation(pool: Pool, joueurId: string): Promise<string | null> {
  const code = genererCodeRecuperation();
  const { rowCount } = await pool.query(`update "user" set "codeRecuperation" = $2 where id = $1 and role = 'joueur'`, [joueurId, await empreinte(code)]);
  return rowCount === 1 ? code : null;
}

/** Retrouver son compte sur un autre appareil. La limite de débit est appliquée dans app.ts. */
export const recuperation = (pool: Pool) =>
  ({
    id: "recuperation",
    endpoints: {
      signInRecuperation: createAuthEndpoint("/sign-in/recuperation", { method: "POST" }, async (ctx) => {
        const saisie = (ctx.body as { code?: unknown } | undefined)?.code;
        const refus = new APIError("FORBIDDEN", { message: "Code de récupération inconnu." });
        if (typeof saisie !== "string" || saisie.length > 40) throw refus;
        const suivant = genererCodeRecuperation();
        // Un code ne sert qu'une fois : il est remplacé dans la même requête.
        const { rows } = await pool.query(
          `update "user" set "codeRecuperation" = $2 where "codeRecuperation" = $1 and role = 'joueur' returning id`,
          [await empreinte(saisie), await empreinte(suivant)],
        );
        const user = rows[0] && (await ctx.context.internalAdapter.findUserById(rows[0].id));
        if (!user) throw refus;
        // Un téléphone perdu ou prêté ne doit pas rester connecté.
        await pool.query(`delete from session where "userId" = $1`, [user.id]);
        const session = await ctx.context.internalAdapter.createSession(user.id);
        await setSessionCookie(ctx, { session, user });
        return ctx.json({ code: suivant });
      }),
    },
  }) satisfies BetterAuthPlugin;
