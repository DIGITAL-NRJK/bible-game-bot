const test = require("node:test");
const assert = require("node:assert");
const Module = require("node:module");

// Base factice : les tests ne contactent jamais Supabase.
const chargerOriginal = Module._load;
const insertion = { select: () => ({ single: async () => ({ data: { id: "duel-1" }, error: null }) }) };
const fauxDb = { supabase: { from: () => ({ insert: () => insertion }) }, getScore: async () => ({ points_totaux: 100 }), calculerPoints: () => 20 };
Module._load = function (demande, ...reste) {
  if (demande === "./database.js") return fauxDb;
  return chargerOriginal.call(this, demande, ...reste);
};

const { estBonneDevinette, estBonneMemorisation } = require("../reponses.js");
const { avecVerrou } = require("../verrou.js");
const { verifierCouvrefeu, fuseauValide } = require("../couvre-feu.js");
const duels = require("../duel-manager.js");

test("une liste de noms ne fait plus gagner", () => {
  assert.equal(estBonneDevinette("Moïse Jonas David Paul", "Jonas"), false);
  assert.equal(estBonneDevinette("c'est Moise !", "Moïse"), true);
  assert.equal(estBonneDevinette("le roi David", "Roi David"), true);
  assert.equal(estBonneDevinette("", "Jonas"), false);
});

test("mémorisation : mots manquants ou verset entier seulement", () => {
  assert.equal(estBonneMemorisation("unique monde", "monde,unique"), true);
  assert.equal(estBonneMemorisation("monde terre ciel unique", "monde,unique"), false);
  assert.equal(estBonneMemorisation("Jésus pleura.", "pleura", "Jésus pleura"), true);
});

test("fuseau invalide refusé sans bloquer le groupe", () => {
  assert.equal(fuseauValide("Europe/Paris"), true);
  assert.equal(fuseauValide("Europe/Pariss"), false);
  assert.doesNotThrow(() => verifierCouvrefeu({ fuseau_horaire: "n'importe quoi" }));
});

test("seul le joueur défié accepte ou refuse un duel", async () => {
  const groupe = { id: "g", id_telegram: -1 };
  await duels.creerDuel(groupe, { id: "a", id_telegram: 1 }, { id: "b", id_telegram: 2 });
  assert.deepEqual(await duels.accepterDuel("duel-1", 3), { interdit: true });
  assert.deepEqual(await duels.refuserDuel("duel-1", 1), { interdit: true });
  fauxDb.supabase.from = () => ({ update: () => ({ eq: async () => ({}) }) });
  const refus = await duels.refuserDuel("duel-1", 2);
  assert.equal(refus.joueur2.id_telegram, 2);
});

test("le verrou évite de perdre des écritures", async () => {
  let score = 0;
  const ajouter = () => avecVerrou("k", async () => {
    const lu = score;
    await new Promise((r) => setTimeout(r, 5));
    score = lu + 10;
  });
  await Promise.all([ajouter(), ajouter(), ajouter()]);
  assert.equal(score, 30);
});
