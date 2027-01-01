import type { Pool } from "pg";

// Durée annoncée sur la page d'information : la changer oblige à mettre la page à jour.
const INACTIVITE = "12 months";

// Supprime les joueurs sans connexion depuis 12 mois (jamais les responsables) et les sessions périmées.
export async function purger(pool: Pool): Promise<number> {
  const { rowCount } = await pool.query(
    `delete from "user" u
     where u.role = 'joueur'
       and u."updatedAt" < now() - $1::interval
       and not exists (select 1 from session s where s."userId" = u.id and s."updatedAt" >= now() - $1::interval)`,
    [INACTIVITE],
  );
  await pool.query(`delete from session where "expiresAt" < now()`);
  return rowCount ?? 0;
}
