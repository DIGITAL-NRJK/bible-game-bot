import { Pool } from "pg";
import { app } from "./app";
import type { Env } from "./env";
import { purger } from "./purge";

export default {
  fetch: app.fetch,
  // Déclenché chaque nuit (voir « triggers » dans wrangler.jsonc).
  async scheduled(_evenement: unknown, env: Env) {
    const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
    try {
      console.log("Comptes inactifs supprimés :", await purger(pool));
    } finally {
      await pool.end();
    }
  },
};
