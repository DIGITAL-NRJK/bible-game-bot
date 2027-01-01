import { Pool } from "pg";
import { app } from "./app";
import { expirerDefis } from "./defis";
import type { Env } from "./env";
import { purger } from "./purge";

export { PartiePlateau } from "./partie-do";

export default {
  fetch: app.fetch,
  // Déclenché chaque nuit (voir « triggers » dans wrangler.jsonc).
  async scheduled(_evenement: unknown, env: Env) {
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
    try {
      await expirerDefis(pool);
      console.log("Comptes inactifs supprimés :", await purger(pool));
    } finally {
      await pool.end();
    }
  },
};
