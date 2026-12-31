// Applique les migrations SQL dans l'ordre : DATABASE_URL=... node db/migrer.mjs
import { readdir, readFile } from "node:fs/promises";
import pg from "pg";

const dossier = new URL("./migrations/", import.meta.url);
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
await client.query("create table if not exists schema_migrations (nom text primary key, le timestamptz not null default now())");

for (const nom of (await readdir(dossier)).filter((f) => f.endsWith(".sql")).sort()) {
  const { rowCount } = await client.query("select 1 from schema_migrations where nom = $1", [nom]);
  if (rowCount) continue;
  await client.query("begin");
  try {
    await client.query(await readFile(new URL(nom, dossier), "utf8"));
    await client.query("insert into schema_migrations (nom) values ($1)", [nom]);
    await client.query("commit");
    console.log("Appliquée :", nom);
  } catch (erreur) {
    await client.query("rollback");
    throw erreur;
  }
}
await client.end();
