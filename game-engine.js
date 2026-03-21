// ============================================
// GAME ENGINE v3 — Niveaux, lobby universel, mémorisation
// ============================================

const db = require("./database.js");

const partiesActives = new Map();

const DUREE_LOBBY = 15000;
const NB_QUESTIONS = 5;
const DELAI_ENTRE_QUESTIONS = 3000;

// Timer par niveau (ms)
const TIMER_PAR_NIVEAU = {
  1: 12000,  // Facile
  2: 12000,  // Intermédiaire
  3: 10000,  // Difficile
  boss: 8000, // Boss
};

// ============================================
// LOBBY UNIVERSEL (QCM, Devinette, Mémorisation)
// ============================================

function creerLobby(groupeTelegramId, groupe, typeJeu, niveau, lanceur, onLobbyFerme, onPasAssez) {
  const lobby = {
    groupe, typeJeu, niveau, phase: "lobby",
    participants: new Map(),
    timer: null,
  };

  lobby.participants.set(lanceur.id_telegram, { joueur: lanceur, pseudo: lanceur.pseudo });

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
  const p = partiesActives.get(groupeTelegramId);
  if (!p || p.phase !== "lobby") return { inscrit: false, raison: "Pas de lobby ouvert." };
  if (p.participants.has(idTelegram)) return { inscrit: false, raison: "Déjà inscrit !" };
  p.participants.set(idTelegram, { joueur, pseudo: joueur.pseudo });
  return { inscrit: true, total: p.participants.size };
}

// ============================================
// Récupérer les questions filtrées par difficulté
// ============================================

async function getQuestionsFiltrees(typeJeu, niveau, nombre) {
  let query = db.supabase.from("questions").select("*").eq("type_jeu", typeJeu);

  if (niveau === "boss") {
    query = query.gte("difficulte", 3);
  } else {
    query = query.eq("difficulte", parseInt(niveau));
  }

  const { data } = await query;
  if (!data || data.length < nombre) {
    // Fallback : prendre toutes les questions du type si pas assez au niveau demandé
    const { data: fallback } = await db.supabase.from("questions").select("*").eq("type_jeu", typeJeu);
    if (!fallback || fallback.length < nombre) return null;
    return fallback.sort(() => Math.random() - 0.5).slice(0, nombre);
  }
  return data.sort(() => Math.random() - 0.5).slice(0, nombre);
}

function getTimerPourNiveau(niveau) {
  return TIMER_PAR_NIVEAU[niveau] || TIMER_PAR_NIVEAU[parseInt(niveau)] || 12000;
}

// ============================================
// PARTIE QCM (avec niveaux)
// ============================================

async function lancerPartieQCM(groupeTelegramId, groupe, participants, niveau, envoyerQuestion, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("qcm", niveau, NB_QUESTIONS);
  if (!questions) { envoyerFin(null); partiesActives.delete(groupeTelegramId); return; }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "qcm", statut: "en_cours", expire_a: new Date(Date.now() + 120000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeTelegramId);
  Object.assign(p, {
    phase: "en_cours", questions, questionActuelle: 0, session, scoresPartie,
    reponduQuestion: new Set(), debutQuestion: null, timerQuestion: null,
    timerMs: getTimerPourNiveau(niveau),
    envoyerQuestion, envoyerResultat, envoyerFin,
  });

  await envoyerQuestionSuivanteQCM(groupeTelegramId);
}

async function envoyerQuestionSuivanteQCM(groupeTelegramId) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { await terminerPartie(groupeTelegramId); return; }

  const q = p.questions[p.questionActuelle];
  p.debutQuestion = Date.now();
  p.envoyerQuestion(q, p.questionActuelle + 1, p.questions.length);

  p.timerQuestion = setTimeout(() => {
    p.envoyerResultat(q);
    p.questionActuelle++;
    setTimeout(() => envoyerQuestionSuivanteQCM(groupeTelegramId), DELAI_ENTRE_QUESTIONS);
  }, p.timerMs);
}

function traiterReponseQCM(groupeTelegramId, idTelegram, choixIndex) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p || p.phase !== "en_cours" || p.typeJeu !== "qcm") return null;
  if (!p.scoresPartie.has(idTelegram)) return { pasInscrit: true };

  const idx = p.questionActuelle;
  const cle = `${idTelegram}_${idx}`;
  if (p.reponduQuestion.has(cle)) return { dejaRepondu: true };
  p.reponduQuestion.add(cle);

  const q = p.questions[idx];
  const rep = q.options[parseInt(choixIndex)];
  const ok = rep === q.reponse_correcte;
  const ms = Date.now() - p.debutQuestion;
  const pts = ok ? db.calculerPoints(ms, q.difficulte || 1) : 0;

  const s = p.scoresPartie.get(idTelegram);
  s.points += pts;
  if (ok) s.bonnes++;

  let tousRepondu = true;
  for (const [id] of p.scoresPartie) { if (!p.reponduQuestion.has(`${id}_${idx}`)) { tousRepondu = false; break; } }

  return { estCorrecte: ok, points: pts, tempsMs: ms, bonneReponse: q.reponse_correcte, tousRepondu, question: q };
}

function avancerSiTousRepondu(groupeTelegramId) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p) return;
  if (p.timerQuestion) { clearTimeout(p.timerQuestion); p.timerQuestion = null; }
  const q = p.questions[p.questionActuelle];
  p.envoyerResultat(q);
  p.questionActuelle++;
  setTimeout(() => {
    if (p.typeJeu === "qcm") envoyerQuestionSuivanteQCM(groupeTelegramId);
    else if (p.typeJeu === "memorisation") envoyerQuestionSuivanteMemo(groupeTelegramId);
  }, DELAI_ENTRE_QUESTIONS);
}

// ============================================
// PARTIE DEVINETTE (avec lobby + niveaux)
// ============================================

async function lancerPartieDevinette(groupeTelegramId, groupe, participants, niveau, envoyerIndice, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("qui_suis_je", niveau, NB_QUESTIONS);
  if (!questions) { envoyerFin(null); partiesActives.delete(groupeTelegramId); return; }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "qui_suis_je", statut: "en_cours", expire_a: new Date(Date.now() + 180000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeTelegramId);
  Object.assign(p, {
    phase: "en_cours", typeJeu: "qui_suis_je", questions, questionActuelle: 0, session, scoresPartie,
    debutQuestion: null, indiceActuel: 0, trouve: false, timerIndice: null, timerTimeout: null,
    envoyerIndice, envoyerResultat, envoyerFin,
  });

  lancerDevinetteRonde(groupeTelegramId);
}

function lancerDevinetteRonde(groupeTelegramId) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { terminerPartie(groupeTelegramId); return; }

  const q = p.questions[p.questionActuelle];
  const indices = q.options;
  p.debutQuestion = Date.now();
  p.indiceActuel = 0;
  p.trouve = false;

  // Envoyer le premier indice
  const num = p.questionActuelle + 1;
  p.envoyerIndice(`🔎 Devinette ${num}/${p.questions.length}\n\nIndice 1/${indices.length} : ${indices[0]}\n\n💬 Tapez le nom du personnage !`);

  // Indices suivants toutes les 10s
  p.timerIndice = setInterval(() => {
    p.indiceActuel++;
    if (p.indiceActuel >= indices.length || p.trouve) {
      clearInterval(p.timerIndice);
      return;
    }
    p.envoyerIndice(`🔎 Indice ${p.indiceActuel + 1}/${indices.length} : ${indices[p.indiceActuel]}`);
  }, 10000);

  // Timeout après 45s par question
  p.timerTimeout = setTimeout(() => {
    if (!p.trouve) {
      clearInterval(p.timerIndice);
      p.envoyerResultat(q, null); // personne n'a trouvé
      p.questionActuelle++;
      setTimeout(() => lancerDevinetteRonde(groupeTelegramId), DELAI_ENTRE_QUESTIONS);
    }
  }, 45000);
}

function verifierReponseDevinette(groupeTelegramId, idTelegram, texte) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p || p.typeJeu !== "qui_suis_je" || p.phase !== "en_cours" || p.trouve) return null;
  if (!p.scoresPartie.has(idTelegram)) return null; // pas inscrit

  const q = p.questions[p.questionActuelle];
  const correct = texte.toLowerCase().trim().includes(q.reponse_correcte.toLowerCase().trim());
  if (!correct) return { correct: false };

  p.trouve = true;
  if (p.timerIndice) clearInterval(p.timerIndice);
  if (p.timerTimeout) clearTimeout(p.timerTimeout);

  const indicesUtilises = p.indiceActuel + 1;
  const ms = Date.now() - p.debutQuestion;
  let base = indicesUtilises === 1 ? 60 : indicesUtilises === 2 ? 40 : indicesUtilises === 3 ? 25 : 15;
  const pts = base * (q.difficulte || 1);

  const s = p.scoresPartie.get(idTelegram);
  s.points += pts;
  s.bonnes++;

  // Passer à la devinette suivante après un court délai
  p.questionActuelle++;
  setTimeout(() => lancerDevinetteRonde(groupeTelegramId), DELAI_ENTRE_QUESTIONS + 2000);

  return {
    correct: true, points: pts, indicesUtilises, totalIndices: q.options.length,
    tempsMs: ms, reponseCorrecte: q.reponse_correcte, reference: q.reference_biblique, question: q,
  };
}

// ============================================
// PARTIE MEMORISATION (verset à trous)
// ============================================

async function lancerPartieMemo(groupeTelegramId, groupe, participants, niveau, envoyerVerset, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("memorisation", niveau, NB_QUESTIONS);
  if (!questions) { envoyerFin(null); partiesActives.delete(groupeTelegramId); return; }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "memorisation", statut: "en_cours", expire_a: new Date(Date.now() + 180000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeTelegramId);
  Object.assign(p, {
    phase: "en_cours", typeJeu: "memorisation", questions, questionActuelle: 0, session, scoresPartie,
    debutQuestion: null, timerQuestion: null, trouve: false,
    timerMs: getTimerPourNiveau(niveau) + 8000, // Plus de temps pour mémorisation
    envoyerVerset, envoyerResultat, envoyerFin,
  });

  envoyerQuestionSuivanteMemo(groupeTelegramId);
}

function envoyerQuestionSuivanteMemo(groupeTelegramId) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { terminerPartie(groupeTelegramId); return; }

  const q = p.questions[p.questionActuelle];
  p.debutQuestion = Date.now();
  p.trouve = false;

  // options[0] contient le verset avec les trous
  const versetATrous = q.options[0];
  const nbMots = q.reponse_correcte.split(",").length;
  const num = p.questionActuelle + 1;

  p.envoyerVerset(q, versetATrous, num, p.questions.length, nbMots);

  // Timeout
  p.timerQuestion = setTimeout(() => {
    if (!p.trouve) {
      p.envoyerResultat(q, null); // personne n'a trouvé
      p.questionActuelle++;
      setTimeout(() => envoyerQuestionSuivanteMemo(groupeTelegramId), DELAI_ENTRE_QUESTIONS);
    }
  }, p.timerMs);
}

function verifierReponseMemo(groupeTelegramId, idTelegram, texte) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p || p.typeJeu !== "memorisation" || p.phase !== "en_cours" || p.trouve) return null;
  if (!p.scoresPartie.has(idTelegram)) return null;

  const q = p.questions[p.questionActuelle];
  const motsCibles = q.reponse_correcte.split(",").map((m) => m.trim().toLowerCase());
  const texteNorm = texte.toLowerCase().trim();

  // Vérifier que TOUS les mots manquants sont présents
  const tousPresents = motsCibles.every((mot) => texteNorm.includes(mot));
  if (!tousPresents) return { correct: false };

  p.trouve = true;
  if (p.timerQuestion) { clearTimeout(p.timerQuestion); p.timerQuestion = null; }

  const ms = Date.now() - p.debutQuestion;
  const base = 30 * motsCibles.length; // 30 pts par mot trouvé
  const bonus = ms < 5000 ? 1.5 : ms < 10000 ? 1.2 : 1.0;
  const pts = Math.ceil(base * bonus * (q.difficulte || 1));

  const s = p.scoresPartie.get(idTelegram);
  s.points += pts;
  s.bonnes++;

  p.questionActuelle++;
  setTimeout(() => envoyerQuestionSuivanteMemo(groupeTelegramId), DELAI_ENTRE_QUESTIONS + 1000);

  return {
    correct: true, points: pts, tempsMs: ms,
    reponseCorrecte: q.reponse_correcte, reference: q.reference_biblique, question: q,
  };
}

// ============================================
// FIN DE PARTIE (commun à tous les modes)
// ============================================

async function terminerPartie(groupeTelegramId) {
  const p = partiesActives.get(groupeTelegramId);
  if (!p) return;

  if (p.timerQuestion) clearTimeout(p.timerQuestion);
  if (p.timerIndice) clearInterval(p.timerIndice);
  if (p.timerTimeout) clearTimeout(p.timerTimeout);

  const classement = Array.from(p.scoresPartie.entries())
    .map(([id, s]) => ({ idTelegram: id, pseudo: s.pseudo, joueur: s.joueur, points: s.points, bonnes: s.bonnes, total: p.questions.length }))
    .sort((a, b) => b.points - a.points);

  for (const e of classement) {
    if (!e.joueur) continue;
    await db.mettreAJourScore(e.joueur.id, p.groupe.id, e.points, e.bonnes > 0);
  }

  if (p.session) {
    await db.supabase.from("sessions").update({ statut: "terminee", heure_fin: new Date().toISOString() }).eq("id", p.session.id);
  }

  const callback = p.envoyerFin;
  partiesActives.delete(groupeTelegramId);
  callback(classement);
}

// ============================================
// UTILITAIRES
// ============================================

function aPartieActive(gId) { return partiesActives.has(gId); }
function getPartieActive(gId) { return partiesActives.get(gId); }

async function nettoyerSessionsExpirees() {
  await db.supabase.from("sessions").update({ statut: "expiree", heure_fin: new Date().toISOString() }).eq("statut", "en_cours").lt("expire_a", new Date().toISOString());
}

module.exports = {
  creerLobby, rejoindrePartie,
  lancerPartieQCM, traiterReponseQCM, avancerSiTousRepondu,
  lancerPartieDevinette, verifierReponseDevinette,
  lancerPartieMemo, verifierReponseMemo,
  aPartieActive, getPartieActive, nettoyerSessionsExpirees,
  DUREE_LOBBY, getTimerPourNiveau,
};