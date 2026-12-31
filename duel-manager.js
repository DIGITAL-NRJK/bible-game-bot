// ============================================
// DUEL MANAGER v2 — avec timeout automatique par question
// ============================================

const db = require("./database.js");

const duelsEnAttente = new Map();
const duelsEnCours = new Map();

const DUEL_QUESTION_TIMEOUT = 15000; // 15s par question de duel

async function trouverAdversaire(idGroupe, idJoueurExclu) {
  const { data } = await db.supabase.from("scores").select("id_joueur").eq("id_groupe", idGroupe).neq("id_joueur", idJoueurExclu).order("dernier_jeu", { ascending: false }).limit(10);
  if (!data || data.length === 0) return null;
  const id = data[Math.floor(Math.random() * data.length)].id_joueur;
  const { data: adv } = await db.supabase.from("joueurs").select("*").eq("id", id).single();
  return adv;
}

async function creerDuel(groupe, joueur1, joueur2, pointsMises = 10) {
  const s1 = await db.getScore(joueur1.id, groupe.id);
  if (!s1 || s1.points_totaux < pointsMises) return { erreur: `Pas assez de points (${s1 ? s1.points_totaux : 0}/${pointsMises}).` };
  const s2 = await db.getScore(joueur2.id, groupe.id);
  if (!s2 || s2.points_totaux < pointsMises) return { erreur: `${joueur2.pseudo} n'a pas assez de points.` };

  const { data: duel, error } = await db.supabase.from("duels").insert({ id_groupe: groupe.id, id_joueur_1: joueur1.id, id_joueur_2: joueur2.id, points_mises: pointsMises, statut: "en_attente" }).select().single();
  if (error) return { erreur: "Erreur création duel." };

  const etat = { duel, joueur1, joueur2, groupe, timer: setTimeout(() => expirerDuel(duel.id), 60000) };
  duelsEnAttente.set(duel.id, etat);
  return { duel, joueur1, joueur2 };
}

// Seul le joueur défié peut accepter ou refuser.
async function accepterDuel(duelId, idTelegram) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return null;
  if (etat.joueur2.id_telegram !== idTelegram) return { interdit: true };
  if (duelsEnCours.has(etat.groupe.id_telegram)) return { occupe: true };
  clearTimeout(etat.timer);
  duelsEnAttente.delete(duelId);

  const { data: questions } = await db.supabase.from("questions").select("*").eq("type_jeu", "qcm");
  if (!questions || questions.length < 3) return null;
  const melange = questions.sort(() => Math.random() - 0.5).slice(0, 3);

  await db.supabase.from("duels").update({ statut: "en_cours" }).eq("id", duelId);

  const d = {
    duel: etat.duel, joueur1: etat.joueur1, joueur2: etat.joueur2, groupe: etat.groupe,
    questions: melange, questionActuelle: 0,
    scores: {
      [etat.joueur1.id_telegram]: { points: 0, bonnes: 0 },
      [etat.joueur2.id_telegram]: { points: 0, bonnes: 0 },
    },
    reponduQuestion: new Set(), debutQuestion: Date.now(),
    questionTimer: null, // Timer auto par question
    onQuestionTimeout: null, // Callback si timeout
  };

  duelsEnCours.set(etat.groupe.id_telegram, d);
  return { premiereQuestion: melange[0], totalQuestions: 3, joueur1: etat.joueur1, joueur2: etat.joueur2, pointsMises: etat.duel.points_mises };
}

async function refuserDuel(duelId, idTelegram) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return null;
  if (etat.joueur2.id_telegram !== idTelegram) return { interdit: true };
  clearTimeout(etat.timer);
  duelsEnAttente.delete(duelId);
  await db.supabase.from("duels").update({ statut: "refuse" }).eq("id", duelId);
  return etat;
}

async function expirerDuel(duelId) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return;
  duelsEnAttente.delete(duelId);
  await db.supabase.from("duels").update({ statut: "expire" }).eq("id", duelId);
}

function aDuelEnCours(groupeId) { return duelsEnCours.has(groupeId); }
function getDuelEnCours(groupeId) { return duelsEnCours.get(groupeId); }

/**
 * Démarre un timer pour la question actuelle du duel.
 * Si les deux joueurs n'ont pas répondu dans 15s, on avance.
 */
function demarrerTimerQuestion(groupeId, onTimeout) {
  const d = duelsEnCours.get(groupeId);
  if (!d) return;
  d.debutQuestion = Date.now();
  d.onQuestionTimeout = onTimeout;

  if (d.questionTimer) clearTimeout(d.questionTimer);
  d.questionTimer = setTimeout(() => {
    // Forcer l'avancement
    if (onTimeout) onTimeout();
  }, DUEL_QUESTION_TIMEOUT);
}

function traiterReponseDuel(groupeId, joueurTelegramId, numeroQuestion, choixIndex) {
  const d = duelsEnCours.get(groupeId);
  if (!d) return null;

  const j1Id = d.joueur1.id_telegram;
  const j2Id = d.joueur2.id_telegram;
  if (joueurTelegramId !== j1Id && joueurTelegramId !== j2Id) return { pasJoueur: true };

  if (Number(numeroQuestion) !== d.questionActuelle + 1) return { expiree: true };

  const cle = `${joueurTelegramId}_${d.questionActuelle}`;
  if (d.reponduQuestion.has(cle)) return { dejaRepondu: true };
  d.reponduQuestion.add(cle);

  const q = d.questions[d.questionActuelle];
  const rep = q.options[parseInt(choixIndex)];
  const ok = rep === q.reponse_correcte;
  const ms = Date.now() - d.debutQuestion;
  const pts = ok ? db.calculerPoints(ms, q.difficulte || 1) : 0;

  d.scores[joueurTelegramId].points += pts;
  if (ok) d.scores[joueurTelegramId].bonnes++;

  const cle1 = `${j1Id}_${d.questionActuelle}`;
  const cle2 = `${j2Id}_${d.questionActuelle}`;
  const tousRepondu = d.reponduQuestion.has(cle1) && d.reponduQuestion.has(cle2);

  if (tousRepondu && d.questionTimer) {
    clearTimeout(d.questionTimer);
    d.questionTimer = null;
  }

  return { estCorrecte: ok, points: pts, tempsMs: ms, tousRepondu, questionNumero: d.questionActuelle + 1, totalQuestions: d.questions.length };
}

function questionSuivanteDuel(groupeId) {
  const d = duelsEnCours.get(groupeId);
  if (!d) return null;
  d.questionActuelle++;
  if (d.questionActuelle >= d.questions.length) return null;
  return { question: d.questions[d.questionActuelle], numero: d.questionActuelle + 1, total: d.questions.length };
}

async function terminerDuel(groupeId) {
  const d = duelsEnCours.get(groupeId);
  if (!d) return null;
  if (d.questionTimer) clearTimeout(d.questionTimer);
  duelsEnCours.delete(groupeId);

  const j1Id = d.joueur1.id_telegram;
  const j2Id = d.joueur2.id_telegram;
  const s1 = d.scores[j1Id];
  const s2 = d.scores[j2Id];
  const mise = d.duel.points_mises;

  let gagnant = null, perdant = null, egalite = false;
  if (s1.points > s2.points) { gagnant = d.joueur1; perdant = d.joueur2; }
  else if (s2.points > s1.points) { gagnant = d.joueur2; perdant = d.joueur1; }
  else egalite = true;

  if (!egalite) {
    await db.ajusterPoints(gagnant.id, d.groupe.id, mise);
    await db.ajusterPoints(perdant.id, d.groupe.id, -mise);
    await mettreAJourProgression(gagnant.id, d.groupe.id, true);
    await mettreAJourProgression(perdant.id, d.groupe.id, false);
  }

  await db.supabase.from("duels").update({ statut: "termine", score_joueur_1: s1.points, score_joueur_2: s2.points, id_gagnant: gagnant ? gagnant.id : null }).eq("id", d.duel.id);

  return { joueur1: { ...d.joueur1, score: s1 }, joueur2: { ...d.joueur2, score: s2 }, gagnant, perdant, egalite, mise };
}

async function mettreAJourProgression(idJoueur, idGroupe, victoire) {
  const { data: prog } = await db.supabase.from("progressions").select("*").eq("id_joueur", idJoueur).eq("id_groupe", idGroupe).single();
  const aujourdhui = new Date().toISOString().split("T")[0];

  if (prog) {
    const maj = { duels_gagnes: prog.duels_gagnes + (victoire ? 1 : 0), duels_perdus: prog.duels_perdus + (victoire ? 0 : 1), mis_a_jour_le: new Date().toISOString() };
    if (victoire) { maj.streak_actuelle = prog.streak_actuelle + 1; if (maj.streak_actuelle > prog.meilleure_streak) maj.meilleure_streak = maj.streak_actuelle; }
    else maj.streak_actuelle = 0;

    if (prog.dernier_jour_joue) {
      const hier = new Date(); hier.setDate(hier.getDate() - 1);
      if (prog.dernier_jour_joue === aujourdhui) { /* rien */ }
      else if (prog.dernier_jour_joue === hier.toISOString().split("T")[0]) maj.jours_consecutifs = prog.jours_consecutifs + 1;
      else maj.jours_consecutifs = 1;
    } else maj.jours_consecutifs = 1;
    maj.dernier_jour_joue = aujourdhui;

    await db.supabase.from("progressions").update(maj).eq("id", prog.id);
  } else {
    await db.supabase.from("progressions").insert({ id_joueur: idJoueur, id_groupe: idGroupe, streak_actuelle: victoire ? 1 : 0, meilleure_streak: victoire ? 1 : 0, duels_gagnes: victoire ? 1 : 0, duels_perdus: victoire ? 0 : 1, jours_consecutifs: 1, dernier_jour_joue: aujourdhui });
  }
}

async function getProgression(idJoueur, idGroupe) {
  const { data } = await db.supabase.from("progressions").select("*").eq("id_joueur", idJoueur).eq("id_groupe", idGroupe).single();
  return data;
}

module.exports = {
  trouverAdversaire, creerDuel, accepterDuel, refuserDuel,
  aDuelEnCours, getDuelEnCours, demarrerTimerQuestion,
  traiterReponseDuel, questionSuivanteDuel, terminerDuel, getProgression,
  DUEL_QUESTION_TIMEOUT,
};