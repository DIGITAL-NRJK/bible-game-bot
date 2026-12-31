// ============================================
// GAME ENGINE v4 — Countdown, fastest player, progress tracking
// ============================================

const db = require("./database.js");
const { estBonneDevinette, estBonneMemorisation } = require("./reponses.js");

const partiesActives = new Map();

const DUREE_LOBBY = 15000;
const NB_QUESTIONS = 5;
const DELAI_ENTRE_QUESTIONS = 3000;
const TIMER_PAR_NIVEAU = { 1: 12000, 2: 12000, 3: 10000, boss: 8000 };

// Anti-spam : dernier /bible par groupe
const dernierBible = new Map();

function verifierAntiSpam(groupeId) {
  const dernier = dernierBible.get(groupeId);
  const maintenant = Date.now();
  if (dernier && maintenant - dernier < 60000) {
    const reste = Math.ceil((60000 - (maintenant - dernier)) / 1000);
    return { ok: false, reste };
  }
  dernierBible.set(groupeId, maintenant);
  return { ok: true };
}

// Barre de progression : ██████░░░░ 3/5
function barreProgression(actuel, total) {
  const plein = Math.round((actuel / total) * 10);
  const vide = 10 - plein;
  return "█".repeat(plein) + "░".repeat(vide) + ` ${actuel}/${total}`;
}

function getTimerPourNiveau(niveau) {
  return TIMER_PAR_NIVEAU[niveau] || TIMER_PAR_NIVEAU[parseInt(niveau)] || 12000;
}

function getTimerAffichage(niveau) {
  return Math.round(getTimerPourNiveau(niveau) / 1000);
}

// ============================================
// LOBBY avec countdown
// ============================================

function creerLobby(groupeId, groupe, typeJeu, niveau, lanceur, onCountdown, onLobbyFerme, onPasAssez) {
  const lobby = {
    groupe, typeJeu, niveau, phase: "lobby",
    participants: new Map(),
    timer: null, countdownTimer: null,
  };

  lobby.participants.set(lanceur.id_telegram, { joueur: lanceur, pseudo: lanceur.pseudo });

  // Countdown à 10s, 5s, 3s
  const countdowns = [
    { delai: 5000, texte: "⏱️ 10 secondes..." },
    { delai: 10000, texte: "⏱️ 5 secondes..." },
    { delai: 12000, texte: "⏱️ 3... 2... 1..." },
  ];

  lobby.countdownTimers = countdowns.map((c) =>
    setTimeout(() => {
      if (lobby.phase === "lobby") onCountdown(c.texte, lobby.participants.size);
    }, c.delai)
  );

  // Fermer le lobby après 15s
  lobby.timer = setTimeout(() => {
    lobby.countdownTimers.forEach((t) => clearTimeout(t));
    if (lobby.participants.size < 1) {
      partiesActives.delete(groupeId);
      onPasAssez();
      return;
    }
    onLobbyFerme(Array.from(lobby.participants.values()));
  }, DUREE_LOBBY);

  partiesActives.set(groupeId, lobby);
  return lobby;
}

function rejoindrePartie(groupeId, idTelegram, joueur) {
  const p = partiesActives.get(groupeId);
  if (!p) return { inscrit: false, raison: "Aucune partie en cours." };
  if (p.phase !== "lobby") return { inscrit: false, raison: "⏰ Trop tard ! Les inscriptions sont fermées." };
  if (p.participants.has(idTelegram)) return { inscrit: false, raison: "Déjà inscrit !" };
  p.participants.set(idTelegram, { joueur, pseudo: joueur.pseudo });
  return { inscrit: true, total: p.participants.size };
}

// ============================================
// PARTIE QCM
// ============================================

async function lancerPartieQCM(groupeId, groupe, participants, niveau, envoyerQuestion, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("qcm", niveau, NB_QUESTIONS);
  if (!questions || questions.length === 0) {
    envoyerFin(null, `Pas assez de questions QCM au niveau ${niveau}. Ajoute-en dans Supabase !`);
    partiesActives.delete(groupeId);
    return;
  }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "qcm", statut: "en_cours", expire_a: new Date(Date.now() + 180000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeId);
  Object.assign(p, {
    phase: "en_cours", questions, questionActuelle: 0, session, scoresPartie,
    reponduQuestion: new Set(), debutQuestion: null, timerQuestion: null,
    timerMs: getTimerPourNiveau(niveau),
    // Tracking du plus rapide par question
    plusRapide: new Map(), // idx → { pseudo, tempsMs, points }
    envoyerQuestion, envoyerResultat, envoyerFin,
  });

  await envoyerQuestionSuivanteQCM(groupeId);
}

async function envoyerQuestionSuivanteQCM(groupeId) {
  const p = partiesActives.get(groupeId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { await terminerPartie(groupeId); return; }

  const q = p.questions[p.questionActuelle];
  p.debutQuestion = Date.now();
  p.questionOuverte = true;
  const timerSec = Math.round(p.timerMs / 1000);

  p.envoyerQuestion(q, p.questionActuelle + 1, p.questions.length, timerSec);

  p.timerQuestion = setTimeout(() => {
    p.questionOuverte = false;
    const rapide = p.plusRapide.get(p.questionActuelle);
    p.envoyerResultat(q, rapide, compterReponses(p, p.questionActuelle));
    p.questionActuelle++;
    setTimeout(() => envoyerQuestionSuivanteQCM(groupeId), DELAI_ENTRE_QUESTIONS);
  }, p.timerMs);
}

function traiterReponseQCM(groupeId, idTelegram, numeroQuestion, choixIndex) {
  const p = partiesActives.get(groupeId);
  if (!p || p.phase !== "en_cours" || p.typeJeu !== "qcm") return null;
  if (!p.scoresPartie.has(idTelegram)) return { pasInscrit: true };

  const idx = p.questionActuelle;
  // Un bouton d'une ancienne question, ou un clic entre deux questions, ne compte pas.
  if (!p.questionOuverte || Number(numeroQuestion) !== idx + 1) return { expiree: true };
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

  // Tracker le plus rapide
  if (ok && (!p.plusRapide.has(idx) || ms < p.plusRapide.get(idx).tempsMs)) {
    p.plusRapide.set(idx, { pseudo: s.pseudo, tempsMs: ms, points: pts });
  }

  const nbRepondu = compterReponses(p, idx);
  const nbTotal = p.scoresPartie.size;

  let tousRepondu = true;
  for (const [id] of p.scoresPartie) { if (!p.reponduQuestion.has(`${id}_${idx}`)) { tousRepondu = false; break; } }

  return { estCorrecte: ok, points: pts, tempsMs: ms, bonneReponse: q.reponse_correcte, tousRepondu, question: q, nbRepondu, nbTotal };
}

function avancerSiTousRepondu(groupeId) {
  const p = partiesActives.get(groupeId);
  if (!p || !p.questionOuverte) return;
  p.questionOuverte = false;
  if (p.timerQuestion) { clearTimeout(p.timerQuestion); p.timerQuestion = null; }
  const q = p.questions[p.questionActuelle];
  const rapide = p.plusRapide.get(p.questionActuelle);
  p.envoyerResultat(q, rapide, compterReponses(p, p.questionActuelle));
  p.questionActuelle++;
  setTimeout(() => {
    if (p.typeJeu === "qcm") envoyerQuestionSuivanteQCM(groupeId);
    else if (p.typeJeu === "memorisation") envoyerQuestionSuivanteMemo(groupeId);
  }, DELAI_ENTRE_QUESTIONS);
}

function compterReponses(p, idx) {
  let n = 0;
  for (const [id] of p.scoresPartie) { if (p.reponduQuestion.has(`${id}_${idx}`)) n++; }
  return n;
}

// ============================================
// DEVINETTE (avec lobby)
// ============================================

async function lancerPartieDevinette(groupeId, groupe, participants, niveau, envoyerIndice, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("qui_suis_je", niveau, NB_QUESTIONS);
  if (!questions || questions.length === 0) {
    envoyerFin(null, `Pas assez de devinettes au niveau ${niveau}.`);
    partiesActives.delete(groupeId);
    return;
  }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "qui_suis_je", statut: "en_cours", expire_a: new Date(Date.now() + 300000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeId);
  Object.assign(p, {
    phase: "en_cours", typeJeu: "qui_suis_je", questions, questionActuelle: 0, session, scoresPartie,
    debutQuestion: null, indiceActuel: 0, trouve: false, timerIndice: null, timerTimeout: null,
    envoyerIndice, envoyerResultat, envoyerFin,
  });

  lancerDevinetteRonde(groupeId);
}

function lancerDevinetteRonde(groupeId) {
  const p = partiesActives.get(groupeId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { terminerPartie(groupeId); return; }

  const q = p.questions[p.questionActuelle];
  const indices = q.options;
  p.debutQuestion = Date.now();
  p.indiceActuel = 0;
  p.trouve = false;

  const num = p.questionActuelle + 1;
  const barre = barreProgression(num, p.questions.length);
  p.envoyerIndice(`🔎 Devinette ${barre}\n\nIndice 1/${indices.length} : ${indices[0]}\n\n💬 Tapez le nom !`);

  p.timerIndice = setInterval(() => {
    p.indiceActuel++;
    if (p.indiceActuel >= indices.length || p.trouve) { clearInterval(p.timerIndice); return; }
    p.envoyerIndice(`🔎 Indice ${p.indiceActuel + 1}/${indices.length} : ${indices[p.indiceActuel]}`);
  }, 10000);

  p.timerTimeout = setTimeout(() => {
    if (!p.trouve) {
      clearInterval(p.timerIndice);
      p.envoyerResultat(q, null);
      p.questionActuelle++;
      setTimeout(() => lancerDevinetteRonde(groupeId), DELAI_ENTRE_QUESTIONS);
    }
  }, 45000);
}

function verifierReponseDevinette(groupeId, idTelegram, texte) {
  const p = partiesActives.get(groupeId);
  if (!p || p.typeJeu !== "qui_suis_je" || p.phase !== "en_cours" || p.trouve) return null;
  if (!p.scoresPartie.has(idTelegram)) return null;

  const q = p.questions[p.questionActuelle];
  if (!estBonneDevinette(texte, q.reponse_correcte)) return { correct: false };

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

  p.questionActuelle++;
  setTimeout(() => lancerDevinetteRonde(groupeId), DELAI_ENTRE_QUESTIONS + 2000);

  return { correct: true, points: pts, indicesUtilises, totalIndices: q.options.length, tempsMs: ms, reponseCorrecte: q.reponse_correcte, reference: q.reference_biblique, question: q };
}

// ============================================
// MEMORISATION
// ============================================

async function lancerPartieMemo(groupeId, groupe, participants, niveau, envoyerVerset, envoyerResultat, envoyerFin) {
  const questions = await getQuestionsFiltrees("memorisation", niveau, NB_QUESTIONS);
  if (!questions || questions.length === 0) {
    envoyerFin(null, `Pas assez de versets de mémorisation au niveau ${niveau}.`);
    partiesActives.delete(groupeId);
    return;
  }

  const { data: session } = await db.supabase
    .from("sessions").insert({ id_groupe: groupe.id, type_jeu: "memorisation", statut: "en_cours", expire_a: new Date(Date.now() + 300000).toISOString() })
    .select().single();

  const scoresPartie = new Map();
  for (const [id, p] of participants) scoresPartie.set(id, { pseudo: p.pseudo, joueur: p.joueur, points: 0, bonnes: 0 });

  const p = partiesActives.get(groupeId);
  Object.assign(p, {
    phase: "en_cours", typeJeu: "memorisation", questions, questionActuelle: 0, session, scoresPartie,
    debutQuestion: null, timerQuestion: null, trouve: false,
    timerMs: getTimerPourNiveau(niveau) + 8000,
    envoyerVerset, envoyerResultat, envoyerFin,
  });

  envoyerQuestionSuivanteMemo(groupeId);
}

function envoyerQuestionSuivanteMemo(groupeId) {
  const p = partiesActives.get(groupeId);
  if (!p) return;
  if (p.questionActuelle >= p.questions.length) { terminerPartie(groupeId); return; }

  const q = p.questions[p.questionActuelle];
  p.debutQuestion = Date.now();
  p.trouve = false;

  const versetATrous = q.options[0];
  const nbMots = q.reponse_correcte.split(",").length;
  const num = p.questionActuelle + 1;
  const timerSec = Math.round(p.timerMs / 1000);

  p.envoyerVerset(q, versetATrous, num, p.questions.length, nbMots, timerSec);

  p.timerQuestion = setTimeout(() => {
    if (!p.trouve) {
      p.envoyerResultat(q, null);
      p.questionActuelle++;
      setTimeout(() => envoyerQuestionSuivanteMemo(groupeId), DELAI_ENTRE_QUESTIONS);
    }
  }, p.timerMs);
}

function verifierReponseMemo(groupeId, idTelegram, texte) {
  const p = partiesActives.get(groupeId);
  if (!p || p.typeJeu !== "memorisation" || p.phase !== "en_cours" || p.trouve) return null;
  if (!p.scoresPartie.has(idTelegram)) return null;

  const q = p.questions[p.questionActuelle];
  const motsCibles = q.reponse_correcte.split(",");
  if (!estBonneMemorisation(texte, q.reponse_correcte, q.contenu)) return { correct: false };

  p.trouve = true;
  if (p.timerQuestion) { clearTimeout(p.timerQuestion); p.timerQuestion = null; }

  const ms = Date.now() - p.debutQuestion;
  const base = 30 * motsCibles.length;
  const bonus = ms < 5000 ? 1.5 : ms < 10000 ? 1.2 : 1.0;
  const pts = Math.ceil(base * bonus * (q.difficulte || 1));

  const s = p.scoresPartie.get(idTelegram);
  s.points += pts;
  s.bonnes++;

  p.questionActuelle++;
  setTimeout(() => envoyerQuestionSuivanteMemo(groupeId), DELAI_ENTRE_QUESTIONS + 1000);

  return { correct: true, points: pts, tempsMs: ms, reponseCorrecte: q.reponse_correcte, reference: q.reference_biblique, question: q };
}

// ============================================
// FIN DE PARTIE
// ============================================

async function terminerPartie(groupeId) {
  const p = partiesActives.get(groupeId);
  if (!p) return;

  if (p.timerQuestion) clearTimeout(p.timerQuestion);
  if (p.timerIndice) clearInterval(p.timerIndice);
  if (p.timerTimeout) clearTimeout(p.timerTimeout);

  const classement = Array.from(p.scoresPartie.entries())
    .map(([id, s]) => ({ idTelegram: id, pseudo: s.pseudo, joueur: s.joueur, points: s.points, bonnes: s.bonnes, total: p.questions.length }))
    .sort((a, b) => b.points - a.points);

  for (const e of classement) {
    if (!e.joueur) continue;
    await db.mettreAJourScore(e.joueur.id, p.groupe.id, e.points, e.bonnes, e.total);
  }

  if (p.session) {
    await db.supabase.from("sessions").update({ statut: "terminee", heure_fin: new Date().toISOString() }).eq("id", p.session.id);
  }

  const typeJeu = p.typeJeu;
  const niveau = p.niveau;
  const callback = p.envoyerFin;
  partiesActives.delete(groupeId);
  callback(classement, null, typeJeu, niveau);
}

// ============================================
// UTILITAIRES
// ============================================

async function getQuestionsFiltrees(typeJeu, niveau, nombre) {
  let query = db.supabase.from("questions").select("*").eq("type_jeu", typeJeu);
  if (niveau === "boss") query = query.gte("difficulte", 3);
  else query = query.eq("difficulte", parseInt(niveau));
  const { data } = await query;
  if (!data || data.length < Math.min(nombre, 3)) {
    const { data: fallback } = await db.supabase.from("questions").select("*").eq("type_jeu", typeJeu);
    if (!fallback || fallback.length === 0) return null;
    return fallback.sort(() => Math.random() - 0.5).slice(0, Math.min(nombre, fallback.length));
  }
  return data.sort(() => Math.random() - 0.5).slice(0, Math.min(nombre, data.length));
}

function aPartieActive(gId) { return partiesActives.has(gId); }
function getPartieActive(gId) { return partiesActives.get(gId); }

async function nettoyerSessionsExpirees() {
  await db.supabase.from("sessions").update({ statut: "expiree", heure_fin: new Date().toISOString() }).eq("statut", "en_cours").lt("expire_a", new Date().toISOString());
}

module.exports = {
  verifierAntiSpam, barreProgression, getTimerAffichage,
  creerLobby, rejoindrePartie,
  lancerPartieQCM, traiterReponseQCM, avancerSiTousRepondu,
  lancerPartieDevinette, verifierReponseDevinette,
  lancerPartieMemo, verifierReponseMemo,
  aPartieActive, getPartieActive, nettoyerSessionsExpirees,
  DUREE_LOBBY,
};