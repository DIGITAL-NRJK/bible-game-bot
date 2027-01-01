// Corrige des questions déjà en base : DATABASE_URL=... node db/corriger-questions.mjs corrections.json [--appliquer]
// Sans « --appliquer », rien n'est modifié : le script annonce seulement ce qu'il ferait.
// Le fichier contient les réponses : il ne doit jamais entrer dans le dépôt, qui est public.
import { readFile } from "node:fs/promises";
import { isDeepStrictEqual } from "node:util";
import pg from "pg";

const COLONNES = ["contenu", "options", "reponse_correcte", "reference_biblique", "texte_contexte", "lien_bible"];

const [fichier, mode] = process.argv.slice(2);
const appliquer = mode === "--appliquer";
const corrections = JSON.parse(await readFile(fichier, "utf8"));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const bilan = { corrigees: 0, dejaCorrigees: 0, introuvables: 0, modifieesEntreTemps: 0 };
try {
  await client.query("begin");
  for (const { id, avant, apres } of corrections) {
    const { rows } = await client.query(`select ${COLONNES.join(", ")} from questions where id = $1 for update`, [id]);
    const colonnes = COLONNES.filter((c) => c in apres);
    const egale = (attendu) => Object.keys(attendu).every((c) => isDeepStrictEqual(rows[0][c], attendu[c]));
    if (!rows[0]) bilan.introuvables++;
    else if (egale(apres)) bilan.dejaCorrigees++;
    // Une question retouchée depuis la relecture n'est pas écrasée.
    else if (!egale(avant)) {
      bilan.modifieesEntreTemps++;
      console.log(`Laissée telle quelle (différente de la version relue) : ${id} ${rows[0].contenu}`);
    } else {
      await client.query(
        `update questions set ${colonnes.map((c, i) => `${c} = $${i + 2}`).join(", ")} where id = $1`,
        [id, ...colonnes.map((c) => (c === "options" ? JSON.stringify(apres[c]) : apres[c]))],
      );
      bilan.corrigees++;
    }
  }
  await client.query(appliquer ? "commit" : "rollback");
} finally {
  // Une erreur en cours de route ferme la connexion sans « commit » : rien n'est enregistré.
  await client.end();
}
console.log(bilan);
console.log(appliquer ? "Corrections enregistrées." : "Essai à blanc : rien n'a été modifié. Ajoute --appliquer pour enregistrer.");
