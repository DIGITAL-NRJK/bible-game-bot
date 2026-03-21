// ============================================
// GAME ENGINE v2 — Lobby + Parties multi-questions
// ============================================

const db = require("./database.js");

const partiesActives = new Map();

const DUREE_LOBBY = 15000;
const DUREE_PAR_QUESTION = 12000;
const NB_QUESTIONS_QCM = 5;
const DELAI_ENTRE_QUESTIONS = 3000;

// ============================================
// LOBBY
// ============================================

function creerLobby(groupeTelegramId, groupe, typeJeu, lanceur, onLobbyFerme, onPasAssez) {
  const lobby = {
    groupe,
    typeJeu,
    phase: "lobby",
    participants: new Map(),
    timer: null,
  };

  lobby.participants.set(lanceur.id_telegram, {
    joueur: lanceur,
    pseudo: lanceur.pseudo,
  });

  lobby.timer = setTimeout(() => {
    if (lobby.participants.size < 1) {
      partiesActives.delete(groupeTelegramId);
      onPasAssez();
      return;
    }
    onLobbyFerme(Array.from(lobby.participants.values()));
  }, DUREE_LOBBY);

  partiesActives.set(groupeTelegramId, lobby);
  return lobby;
}

function rejoindrePartie(groupeTelegramId, idTelegram, joueur) {
  const partie = partiesActives.get(groupeTelegramId);
  if (!partie || partie.phase !== "lobby") {
    return { inscrit: false, raison: "Pas de lobby ouvert." };
  }
  if (partie.participants.has(idTelegram)) {
    return { inscrit: false, raison: "Tu es déjà inscrit !" };
  }
  partie.participants.set(idTelegram, { joueur, pseudo: joueur.pseudo });
  return { inscrit: true, total: partie.participants.size };
}

// ============================================
// PARTIE QCM MULTI-QUESTIONS
// ============================================

async function lancerPartieQCM(groupeTelegramId, groupe, participants, envoyerQuestion, envoyerResultatQuestion, envoyerFinPartie) {
  const { data: toutesQuestions } = await db.supabase
    .from("questions")
    .select("*")
    .eq("type_jeu", "qcm");

  if (!toutesQuestions || toutesQuestions.length < NB_QUESTIONS_QCM) {
    envoyerFinPartie(null);
    partiesActives.delete(groupeTelegramId);
    return;
  }

  const questions = toutesQuestions.sort(() => Math.random() - 0.5).slice(0, NB_QUESTIONS_QCM);

  const { data: session } = await db.supabase
    .from("sessions")
    .insert({
      id_groupe: groupe.id,
      type_jeu: "qcm",
      statut: "en_cours",
      expire_a: new Date(Date.now() + 120000).toISOString(),
    })
    .select()
    .single();

  const scoresPartie = new Map();
  for (const [idTelegram, p] of participants) {
    scoresPartie.set(idTelegram, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });
  }

  const partie = partiesActives.get(groupeTelegramId);
  Object.assign(partie, {
    phase: "en_cours",
    questions,
    questionActuelle: 0,
    session,
    scoresPartie,
    reponduQuestion: new Set(),
    debutQuestion: null,
    timerQuestion: null,
    envoyerQuestion,
    envoyerResultatQuestion,
    envoyerFinPartie,
  });

  await envoyerQuestionSuivante(groupeTelegramId);
}

async function envoyerQuestionSuivante(groupeTelegramId) {
  const partie = partiesActives.get(groupeTelegramId);
  if (!partie) return;

  const idx = partie.questionActuelle;

  if (idx >= partie.questions.length) {
    await terminerPartieQCM(groupeTelegramId);
    return;
  }

  const question = partie.questions[idx];
  partie.debutQuestion = Date.now();

  partie.envoyerQuestion(question, idx + 1, partie.questions.length);

  partie.timerQuestion = setTimeout(async () => {
    const resultats = getResultatsQuestion(partie, idx);
    partie.envoyerResultatQuestion(resultats, question);

    partie.questionActuelle++;
    setTimeout(() => envoyerQuestionSuivante(groupeTelegramId), DELAI_ENTRE_QUESTIONS);
  }, DUREE_PAR_QUESTION);
}

function traiterReponseQCM(groupeTelegramId, idTelegram, choixIndex) {
  const partie = partiesActives.get(groupeTelegramId);
  if (!partie || partie.phase !== "en_cours") return null;

  if (!partie.scoresPartie.has(idTelegram)) {
    return { pasInscrit: true };
  }

  const idx = partie.questionActuelle;
  const cle = `${idTelegram}_${idx}`;

  if (partie.reponduQuestion.has(cle)) {
    return { dejaRepondu: true };
  }
  partie.reponduQuestion.add(cle);

  const question = partie.questions[idx];
  const reponseDonnee = question.options[parseInt(choixIndex)];
  const estCorrecte = reponseDonnee === question.reponse_correcte;
  const tempsMs = Date.now() - partie.debutQuestion;
  const points = estCorrecte ? db.calculerPoints(tempsMs, question.difficulte || 1) : 0;

  const scoreJoueur = partie.scoresPartie.get(idTelegram);
  scoreJoueur.points += points;
  if (estCorrecte) scoreJoueur.bonnes++;

  let tousRepondu = true;
  for (const [id] of partie.scoresPartie) {
    if (!partie.reponduQuestion.has(`${id}_${idx}`)) {
      tousRepondu = false;
      break;
    }
  }

  return { estCorrecte, points, tempsMs, reponseDonnee, bonneReponse: question.reponse_correcte, tousRepondu };
}

function avancerSiTousRepondu(groupeTelegramId) {
  const partie = partiesActives.get(groupeTelegramId);
  if (!partie) return;

  if (partie.timerQuestion) {
    clearTimeout(partie.timerQuestion);
    partie.timerQuestion = null;
  }

  const idx = partie.questionActuelle;
  const question = partie.questions[idx];
  const resultats = getResultatsQuestion(partie, idx);
  partie.envoyerResultatQuestion(resultats, question);

  partie.questionActuelle++;
  setTimeout(() => envoyerQuestionSuivante(groupeTelegramId), DELAI_ENTRE_QUESTIONS);
}

function getResultatsQuestion(partie, idx) {
  const resultats = [];
  for (const [idTelegram, score] of partie.scoresPartie) {
    resultats.push({
      pseudo: score.pseudo,
      aRepondu: partie.reponduQuestion.has(`${idTelegram}_${idx}`),
    });
  }
  return resultats;
}

async function terminerPartieQCM(groupeTelegramId) {
  const partie = partiesActives.get(groupeTelegramId);
  if (!partie) return;

  if (partie.timerQuestion) clearTimeout(partie.timerQuestion);

  const classement = Array.from(partie.scoresPartie.entries())
    .map(([idTelegram, s]) => ({
      idTelegram, pseudo: s.pseudo, joueur: s.joueur,
      points: s.points, bonnes: s.bonnes, total: partie.questions.length,
    }))
    .sort((a, b) => b.points - a.points);

  for (const entry of classement) {
    if (!entry.joueur) continue;
    await db.mettreAJourScore(entry.joueur.id, partie.groupe.id, entry.points, entry.bonnes > 0);
  }

  if (partie.session) {
    await db.supabase
      .from("sessions")
      .update({ statut: "terminee", heure_fin: new Date().toISOString() })
      .eq("id", partie.session.id);
  }

  const callback = partie.envoyerFinPartie;
  partiesActives.delete(groupeTelegramId);
  callback(classement);
}

// ============================================
// DEVINETTE
// ============================================

async function lancerQuiSuisJe(groupeTelegramId, groupe, envoyerIndice, onTimeout) {
  const question = await db.getQuestionAleatoire("qui_suis_je");
  if (!question) return null;

  const indices = question.options;
  if (!indices || indices.length === 0) return null;

  const { data: session } = await db.supabase
    .from("sessions")
    .insert({ id_groupe: groupe.id, id_question: question.id, type_jeu: "qui_suis_je", statut: "en_cours", expire_a: new Date(Date.now() + 90000).toISOString() })
    .select().single();

  const etat = {
    session, question, phase: "en_cours", typeJeu: "qui_suis_je", groupe,
    debutTimestamp: Date.now(), indices, indiceActuel: 0, trouve: false, timer: null, intervalIndices: null,
  };

  etat.intervalIndices = setInterval(() => {
    etat.indiceActuel++;
    if (etat.indiceActuel >= indices.length) {
      clearInterval(etat.intervalIndices);
      etat.timer = setTimeout(() => {
        if (!etat.trouve) { onTimeout(question.reponse_correcte, question.reference_biblique); terminerDevinette(groupeTelegramId); }
      }, 10000);
      return;
    }
    if (!etat.trouve) envoyerIndice(`🔎 Indice ${etat.indiceActuel + 1}/${indices.length} : ${indices[etat.indiceActuel]}`);
  }, 10000);

  etat.timer = setTimeout(() => {
    if (!etat.trouve) { onTimeout(question.reponse_correcte, question.reference_biblique); terminerDevinette(groupeTelegramId); }
  }, 90000);

  partiesActives.set(groupeTelegramId, etat);
  return { question, premierIndice: indices[0], totalIndices: indices.length };
}

function verifierReponseQuiSuisJe(groupeTelegramId, joueurTelegramId, texte) {
  const etat = partiesActives.get(groupeTelegramId);
  if (!etat || etat.typeJeu !== "qui_suis_je" || etat.trouve) return null;

  const correct = texte.toLowerCase().trim().includes(etat.question.reponse_correcte.toLowerCase().trim());
  if (!correct) return { correct: false };

  etat.trouve = true;
  const indicesUtilises = etat.indiceActuel + 1;
  const tempsMs = Date.now() - etat.debutTimestamp;
  let pointsBase = indicesUtilises === 1 ? 60 : indicesUtilises === 2 ? 40 : indicesUtilises === 3 ? 25 : 15;
  const points = pointsBase * (etat.question.difficulte || 1);

  terminerDevinette(groupeTelegramId);

  return {
    correct: true, points, indicesUtilises, totalIndices: etat.indices.length,
    tempsMs, reponseCorrecte: etat.question.reponse_correcte,
    reference: etat.question.reference_biblique, question: etat.question, session: etat.session,
  };
}

async function terminerDevinette(groupeTelegramId) {
  const etat = partiesActives.get(groupeTelegramId);
  if (!etat) return;
  if (etat.timer) clearTimeout(etat.timer);
  if (etat.intervalIndices) clearInterval(etat.intervalIndices);
  if (etat.session) {
    await db.supabase.from("sessions").update({ statut: "terminee", heure_fin: new Date().toISOString() }).eq("id", etat.session.id);
  }
  partiesActives.delete(groupeTelegramId);
}

// ============================================
// UTILITAIRES
// ============================================

function aPartieActive(groupeTelegramId) { return partiesActives.has(groupeTelegramId); }
function getPartieActive(groupeTelegramId) { return partiesActives.get(groupeTelegramId); }

async function nettoyerSessionsExpirees() {
  await db.supabase.from("sessions").update({ statut: "expiree", heure_fin: new Date().toISOString() }).eq("statut", "en_cours").lt("expire_a", new Date().toISOString());
}

module.exports = {
  creerLobby, rejoindrePartie, lancerPartieQCM, traiterReponseQCM,
  avancerSiTousRepondu, lancerQuiSuisJe, verifierReponseQuiSuisJe,
  aPartieActive, getPartieActive, nettoyerSessionsExpirees, DUREE_LOBBY,
};