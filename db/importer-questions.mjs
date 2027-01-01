// Importe l'export CSV des questions de l'ancienne base : DATABASE_URL=... node db/importer-questions.mjs fichier.csv
// Le fichier contient les réponses : il ne doit jamais entrer dans le dépôt, qui est public.
import { readFile } from "node:fs/promises";
import pg from "pg";

const LIVRES = {
  pentateuque: ["Genèse", "Exode", "Lévitique", "Nombres", "Deutéronome"],
  histoire: ["Josué", "Juges", "Ruth", "Samuel", "Rois", "Chroniques", "Esdras", "Néhémie", "Esther"],
  "poesie-sagesse": ["Job", "Psaume", "Psaumes", "Proverbes", "Ecclésiaste", "Cantique"],
  prophetes: ["Ésaïe", "Jérémie", "Lamentations", "Ézéchiel", "Daniel", "Osée", "Joël", "Amos", "Abdias", "Jonas", "Michée", "Nahum", "Habakuk", "Sophonie", "Aggée", "Zacharie", "Malachie"],
  evangiles: ["Matthieu", "Marc", "Luc", "Jean", "Les Évangiles"],
  actes: ["Actes"],
  lettres: ["Romains", "Corinthiens", "Galates", "Éphésiens", "Philippiens", "Colossiens", "Thessaloniciens", "Timothée", "Tite", "Philémon", "Hébreux", "Jacques", "Pierre", "Jude"],
  apocalypse: ["Apocalypse"],
};

// CSV standard : champs entre guillemets, guillemets doublés, retours à la ligne permis.
function lireCsv(texte) {
  const lignes = [];
  let ligne = [], champ = "", cite = false;
  for (let i = 0; i < texte.length; i++) {
    const c = texte[i];
    if (cite) {
      if (c !== '"') champ += c;
      else if (texte[i + 1] === '"') champ += texte[++i];
      else cite = false;
    } else if (c === '"') cite = true;
    else if (c === ",") { ligne.push(champ); champ = ""; }
    else if (c === "\n") { ligne.push(champ); lignes.push(ligne); ligne = []; champ = ""; }
    else if (c !== "\r") champ += c;
  }
  if (champ || ligne.length) lignes.push([...ligne, champ]);
  const [entetes, ...reste] = lignes;
  return reste.map((l) => Object.fromEntries(entetes.map((e, i) => [e.replace(/^\uFEFF/, ""), l[i] ?? ""])));
}

// « 1 Samuel 16-17 » → « Samuel » ; « Jean 3:16 » → « Jean ».
const livre = (reference) => reference.trim().replace(/^[123]\s+/, "").replace(/\s+\d.*$/, "");

function categorie(q) {
  // La colonne « categorie_slug », facultative, l'emporte (questions du Boss Final, sans référence biblique).
  // « 1 Jean » est une lettre, « Jean » un évangile.
  if (/^[123]\s+Jean\b/.test((q.reference_biblique ?? "").trim())) return "lettres";
  const nom = livre(q.reference_biblique);
  const precise = Object.keys(LIVRES).find((slug) => LIVRES[slug].some((l) => l === nom || nom.startsWith(`${l} `)));
  if (precise) return precise;
  return { "Ancien Testament": "ancien-divers", "Nouveau Testament": "nouveau-divers" }[q.categorie] ?? "general";
}

const questions = lireCsv(await readFile(process.argv[2], "utf8"));
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const vues = new Set();
let ajoutees = 0, doublons = 0, rejetees = 0;
await client.query("begin");
try {
  for (const q of questions) {
    let options;
    try { options = JSON.parse(q.options); } catch { options = null; }
    const valide = Array.isArray(options) && options.length > 0 && q.contenu && q.reponse_correcte &&
      ["qcm", "qui_suis_je", "memorisation", "qui_a_dit"].includes(q.type_jeu) && ["1", "2", "3"].includes(q.difficulte) &&
      (!["qcm", "qui_a_dit"].includes(q.type_jeu) || options.includes(q.reponse_correcte));
    if (!valide) { rejetees++; continue; }
    // Même question et même réponse = doublon, même si les mauvais choix diffèrent.
    // Les devinettes ont toutes le même énoncé : ce sont leurs indices qui les distinguent.
    const cle = JSON.stringify([q.type_jeu, q.type_jeu === "qui_suis_je" ? [...options].sort() : q.contenu, q.reponse_correcte]);
    if (vues.has(cle)) { doublons++; continue; }
    vues.add(cle);
    const resultat = await client.query(
      `insert into questions (id, type_jeu, contenu, options, reponse_correcte, reference_biblique, difficulte, categorie_id, texte_contexte, lien_bible, statut)
       values ($1, $2, $3, $4, $5, $6, $7, (select id from categories where slug = $8), $9, $10, 'publie') on conflict (id) do nothing`,
      [q.id, q.type_jeu, q.contenu, JSON.stringify(options), q.reponse_correcte, q.reference_biblique || null, Number(q.difficulte), q.categorie_slug || categorie(q), q.texte_contexte || null, q.lien_bible || null],
    );
    ajoutees += resultat.rowCount;
  }
  await client.query("commit");
} catch (erreur) {
  await client.query("rollback");
  throw erreur;
}
const { rows } = await client.query(
  `select c.nom, q.difficulte, count(*)::int as n from questions q left join categories c on c.id = q.categorie_id group by c.nom, c.id, q.difficulte order by c.id, q.difficulte`,
);
console.log({ lues: questions.length, ajoutees, doublons, rejetees });
console.table(rows);
await client.end();
