// ============================================
// DATABASE — Connexion et fonctions Supabase
// Phase 3 : support multi-modes
// ============================================

const { createClient } = require("@supabase/supabase-js");
require("dotenv").config();
const { avecVerrou } = require("./verrou.js");

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

// -------------------------------------------
// QUESTIONS
// -------------------------------------------

async function getQuestionAleatoire(typeJeu = "qcm") {
  const { data, error } = await supabase
    .from("questions")
    .select("*")
    .eq("type_jeu", typeJeu);

  if (error) {
    console.error("Erreur récupération question :", error.message);
    return null;
  }
  if (!data || data.length === 0) return null;
  return data[Math.floor(Math.random() * data.length)];
}

// -------------------------------------------
// JOUEURS
// -------------------------------------------

async function trouverOuCreerJoueur(idTelegram, pseudo) {
  const { data: existant } = await supabase
    .from("joueurs")
    .select("*")
    .eq("id_telegram", idTelegram)
    .single();

  if (existant) {
    if (existant.pseudo !== pseudo) {
      await supabase.from("joueurs").update({ pseudo }).eq("id", existant.id);
    }
    return existant;
  }

  const { data: nouveau, error } = await supabase
    .from("joueurs")
    .insert({ id_telegram: idTelegram, pseudo })
    .select()
    .single();

  if (error) {
    console.error("Erreur création joueur :", error.message);
    return null;
  }
  return nouveau;
}

// -------------------------------------------
// GROUPES
// -------------------------------------------

async function trouverOuCreerGroupe(idTelegram, nom) {
  const { data: existant } = await supabase
    .from("groupes")
    .select("*")
    .eq("id_telegram", idTelegram)
    .single();

  if (existant) return existant;

  const { data: nouveau, error } = await supabase
    .from("groupes")
    .insert({ id_telegram: idTelegram, nom: nom || "Groupe sans nom" })
    .select()
    .single();

  if (error) {
    console.error("Erreur création groupe :", error.message);
    return null;
  }
  return nouveau;
}

// -------------------------------------------
// SCORES
// -------------------------------------------

function mettreAJourScore(idJoueur, idGroupe, points, bonnes, total) {
  return avecVerrou(`score:${idJoueur}:${idGroupe}`, () => ecrireScore(idJoueur, idGroupe, points, bonnes, total));
}

// Ajoute ou retire des points sans écraser une écriture concurrente.
function ajusterPoints(idJoueur, idGroupe, delta) {
  return avecVerrou(`score:${idJoueur}:${idGroupe}`, async () => {
    const sc = await getScore(idJoueur, idGroupe);
    if (sc) await supabase.from("scores").update({ points_totaux: Math.max(0, sc.points_totaux + delta) }).eq("id", sc.id);
  });
}

async function ecrireScore(idJoueur, idGroupe, points, bonnes, total) {
  const { data: existant } = await supabase
    .from("scores")
    .select("*")
    .eq("id_joueur", idJoueur)
    .eq("id_groupe", idGroupe)
    .single();

  if (existant) {
    await supabase
      .from("scores")
      .update({
        points_totaux: existant.points_totaux + points,
        bonnes_reponses: existant.bonnes_reponses + bonnes,
        total_reponses: existant.total_reponses + total,
        dernier_jeu: new Date().toISOString(),
      })
      .eq("id", existant.id);
    return existant.points_totaux + points;
  }

  await supabase.from("scores").insert({
    id_joueur: idJoueur,
    id_groupe: idGroupe,
    points_totaux: points,
    bonnes_reponses: bonnes,
    total_reponses: total,
    dernier_jeu: new Date().toISOString(),
  });
  return points;
}

async function getScore(idJoueur, idGroupe) {
  const { data } = await supabase
    .from("scores")
    .select("*")
    .eq("id_joueur", idJoueur)
    .eq("id_groupe", idGroupe)
    .single();
  return data;
}

async function getClassement(idGroupe) {
  const { data } = await supabase
    .from("scores")
    .select("points_totaux, bonnes_reponses, total_reponses, id_joueur")
    .eq("id_groupe", idGroupe)
    .order("points_totaux", { ascending: false })
    .limit(10);

  if (!data) return [];

  const classement = [];
  for (const s of data) {
    const { data: j } = await supabase
      .from("joueurs")
      .select("pseudo")
      .eq("id", s.id_joueur)
      .single();
    classement.push({
      pseudo: j ? j.pseudo : "Inconnu",
      points: s.points_totaux,
      bonnes: s.bonnes_reponses,
      total: s.total_reponses,
    });
  }
  return classement;
}

// -------------------------------------------
// REPONSES
// -------------------------------------------

async function enregistrerReponse(idJoueur, idGroupe, idQuestion, reponseDonnee, estCorrecte, tempsMs, pointsGagnes, idSession) {
  const row = {
    id_joueur: idJoueur,
    id_groupe: idGroupe,
    id_question: idQuestion,
    reponse_donnee: reponseDonnee,
    est_correcte: estCorrecte,
    temps_ms: tempsMs,
    points_gagnes: pointsGagnes,
  };
  if (idSession) row.id_session = idSession;
  const { error } = await supabase.from("reponses").insert(row);
  if (error) console.error("Erreur enregistrement réponse :", error.message);
}

// -------------------------------------------
// CALCULS
// -------------------------------------------

function calculerPoints(tempsMs, difficulte = 1) {
  const base = difficulte * 20;
  if (tempsMs < 3000) return Math.ceil(base * 1.0);
  if (tempsMs < 5000) return Math.ceil(base * 0.8);
  if (tempsMs < 10000) return Math.ceil(base * 0.6);
  if (tempsMs < 15000) return Math.ceil(base * 0.4);
  return Math.ceil(base * 0.2);
}

function getTitre(points) {
  if (points >= 10000) return "👑 Patriarche";
  if (points >= 5000) return "✝️ Apôtre";
  if (points >= 2500) return "🔥 Prophète";
  if (points >= 1000) return "⚔️ Sacrificateur";
  if (points >= 500) return "🕊️ Lévite";
  if (points >= 100) return "📖 Disciple";
  return "🌱 Novice";
}

module.exports = {
  supabase,
  getQuestionAleatoire,
  trouverOuCreerJoueur,
  trouverOuCreerGroupe,
  mettreAJourScore,
  ajusterPoints,
  getScore,
  getClassement,
  enregistrerReponse,
  calculerPoints,
  getTitre,
};
