// ============================================
// DUEL MANAGER — Matchmaking et affrontements 1v1
// ============================================

const db = require("./database.js");

// Duels en attente d'acceptation (clé = duelId)
const duelsEnAttente = new Map();

// Duels en cours (clé = groupeTelegramId)
const duelsEnCours = new Map();

// ============================================
// MATCHMAKING
// ============================================

/**
 * Trouve un adversaire aléatoire parmi les joueurs récents du groupe.
 * Exclut le joueur qui lance le défi.
 */
async function trouverAdversaire(idGroupe, idJoueurExclu) {
  const { data } = await db.supabase
    .from("scores")
    .select("id_joueur")
    .eq("id_groupe", idGroupe)
    .neq("id_joueur", idJoueurExclu)
    .order("dernier_jeu", { ascending: false })
    .limit(10);

  if (!data || data.length === 0) return null;

  // Choisir au hasard parmi les 10 plus récents
  const index = Math.floor(Math.random() * data.length);
  const idAdversaire = data[index].id_joueur;

  const { data: adversaire } = await db.supabase
    .from("joueurs")
    .select("*")
    .eq("id", idAdversaire)
    .single();

  return adversaire;
}

/**
 * Crée un duel en attente d'acceptation.
 */
async function creerDuel(groupe, joueur1, joueur2, pointsMises = 10) {
  // Vérifier que le joueur 1 a assez de points
  const score1 = await db.getScore(joueur1.id, groupe.id);
  if (!score1 || score1.points_totaux < pointsMises) {
    return { erreur: `Tu n'as pas assez de points (${score1 ? score1.points_totaux : 0} pts, ${pointsMises} requis).` };
  }

  // Vérifier que le joueur 2 a assez de points
  const score2 = await db.getScore(joueur2.id, groupe.id);
  if (!score2 || score2.points_totaux < pointsMises) {
    return { erreur: `${joueur2.pseudo} n'a pas assez de points pour ce duel.` };
  }

  // Créer le duel en BDD
  const { data: duel, error } = await db.supabase
    .from("duels")
    .insert({
      id_groupe: groupe.id,
      id_joueur_1: joueur1.id,
      id_joueur_2: joueur2.id,
      points_mises: pointsMises,
      statut: "en_attente",
    })
    .select()
    .single();

  if (error) {
    console.error("Erreur création duel :", error.message);
    return { erreur: "Erreur lors de la création du duel." };
  }

  // Stocker en mémoire avec un timeout de 60s
  const etat = {
    duel,
    joueur1,
    joueur2,
    groupe,
    timer: setTimeout(async () => {
      await expirerDuel(duel.id);
    }, 60000),
  };

  duelsEnAttente.set(duel.id, etat);

  return { duel, joueur1, joueur2 };
}

/**
 * Accepter un duel — retourne les 3 questions.
 */
async function accepterDuel(duelId) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return null;

  clearTimeout(etat.timer);
  duelsEnAttente.delete(duelId);

  // Récupérer 3 questions QCM aléatoires
  const { data: questions } = await db.supabase
    .from("questions")
    .select("*")
    .eq("type_jeu", "qcm");

  if (!questions || questions.length < 3) return null;

  // Mélanger et prendre 3
  const melange = questions.sort(() => Math.random() - 0.5).slice(0, 3);

  // Mettre à jour le statut en BDD
  await db.supabase
    .from("duels")
    .update({ statut: "en_cours" })
    .eq("id", duelId);

  // Stocker le duel en cours
  const duelEnCours = {
    duel: etat.duel,
    joueur1: etat.joueur1,
    joueur2: etat.joueur2,
    groupe: etat.groupe,
    questions: melange,
    questionActuelle: 0,
    scores: {
      [etat.joueur1.id_telegram]: { points: 0, bonnes: 0 },
      [etat.joueur2.id_telegram]: { points: 0, bonnes: 0 },
    },
    reponduQuestion: new Set(), // IDs Telegram qui ont répondu à la question actuelle
    debutQuestion: Date.now(),
    timer: null,
  };

  // Stocker par ID de groupe Telegram (on récupère via le groupe)
  const groupeTelegramId = etat.groupe.id_telegram;
  duelsEnCours.set(groupeTelegramId, duelEnCours);

  return {
    premiereQuestion: melange[0],
    totalQuestions: 3,
    joueur1: etat.joueur1,
    joueur2: etat.joueur2,
    pointsMises: etat.duel.points_mises,
  };
}

/**
 * Refuser un duel.
 */
async function refuserDuel(duelId) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return null;

  clearTimeout(etat.timer);
  duelsEnAttente.delete(duelId);

  await db.supabase
    .from("duels")
    .update({ statut: "refuse" })
    .eq("id", duelId);

  return etat;
}

/**
 * Expirer un duel non accepté.
 */
async function expirerDuel(duelId) {
  const etat = duelsEnAttente.get(duelId);
  if (!etat) return;

  duelsEnAttente.delete(duelId);

  await db.supabase
    .from("duels")
    .update({ statut: "expire" })
    .eq("id", duelId);
}

// ============================================
// PENDANT LE DUEL
// ============================================

/**
 * Vérifie si un groupe a un duel en cours.
 */
function aDuelEnCours(groupeTelegramId) {
  return duelsEnCours.has(groupeTelegramId);
}

/**
 * Récupère le duel en cours d'un groupe.
 */
function getDuelEnCours(groupeTelegramId) {
  return duelsEnCours.get(groupeTelegramId);
}

/**
 * Traite la réponse d'un joueur pendant un duel.
 * Retourne null si pas son tour, ou un objet résultat.
 */
function traiterReponseDuel(groupeTelegramId, joueurTelegramId, choixIndex) {
  const duel = duelsEnCours.get(groupeTelegramId);
  if (!duel) return null;

  // Vérifier que c'est un des deux joueurs
  const j1Id = duel.joueur1.id_telegram;
  const j2Id = duel.joueur2.id_telegram;
  if (joueurTelegramId !== j1Id && joueurTelegramId !== j2Id) {
    return { pasJoueur: true };
  }

  // Vérifier s'il a déjà répondu à cette question
  const cleRepondu = `${joueurTelegramId}_${duel.questionActuelle}`;
  if (duel.reponduQuestion.has(cleRepondu)) {
    return { dejaRepondu: true };
  }
  duel.reponduQuestion.add(cleRepondu);

  // Évaluer la réponse
  const question = duel.questions[duel.questionActuelle];
  const options = question.options;
  const reponseDonnee = options[parseInt(choixIndex)];
  const estCorrecte = reponseDonnee === question.reponse_correcte;
  const tempsMs = Date.now() - duel.debutQuestion;
  const points = estCorrecte ? db.calculerPoints(tempsMs, question.difficulte || 1) : 0;

  // Mettre à jour le score du duel
  duel.scores[joueurTelegramId].points += points;
  if (estCorrecte) duel.scores[joueurTelegramId].bonnes++;

  // Vérifier si les deux joueurs ont répondu
  const cle1 = `${j1Id}_${duel.questionActuelle}`;
  const cle2 = `${j2Id}_${duel.questionActuelle}`;
  const tousRepondu = duel.reponduQuestion.has(cle1) && duel.reponduQuestion.has(cle2);

  return {
    estCorrecte,
    points,
    tempsMs,
    tousRepondu,
    questionNumero: duel.questionActuelle + 1,
    totalQuestions: duel.questions.length,
  };
}

/**
 * Passe à la question suivante du duel.
 * Retourne la question suivante ou null si c'est fini.
 */
function questionSuivanteDuel(groupeTelegramId) {
  const duel = duelsEnCours.get(groupeTelegramId);
  if (!duel) return null;

  duel.questionActuelle++;
  duel.debutQuestion = Date.now();

  if (duel.questionActuelle >= duel.questions.length) {
    return null; // Duel terminé
  }

  return {
    question: duel.questions[duel.questionActuelle],
    numero: duel.questionActuelle + 1,
    total: duel.questions.length,
  };
}

/**
 * Termine un duel et calcule le résultat.
 * Transfère les points misés et met à jour les progressions.
 */
async function terminerDuel(groupeTelegramId) {
  const duel = duelsEnCours.get(groupeTelegramId);
  if (!duel) return null;

  if (duel.timer) clearTimeout(duel.timer);
  duelsEnCours.delete(groupeTelegramId);

  const j1Id = duel.joueur1.id_telegram;
  const j2Id = duel.joueur2.id_telegram;
  const s1 = duel.scores[j1Id];
  const s2 = duel.scores[j2Id];
  const mise = duel.duel.points_mises;

  let gagnant = null;
  let perdant = null;
  let egalite = false;

  if (s1.points > s2.points) {
    gagnant = duel.joueur1;
    perdant = duel.joueur2;
  } else if (s2.points > s1.points) {
    gagnant = duel.joueur2;
    perdant = duel.joueur1;
  } else {
    egalite = true;
  }

  // Transférer les points
  if (!egalite) {
    // Gagnant : +mise
    await db.supabase.rpc("increment_score", {
      p_joueur: gagnant.id,
      p_groupe: duel.groupe.id,
      p_points: mise,
    }).then(() => {}).catch(async () => {
      // Fallback si la fonction RPC n'existe pas
      const score = await db.getScore(gagnant.id, duel.groupe.id);
      if (score) {
        await db.supabase
          .from("scores")
          .update({ points_totaux: score.points_totaux + mise })
          .eq("id", score.id);
      }
    });

    // Perdant : -mise (minimum 0)
    const scorePerdant = await db.getScore(perdant.id, duel.groupe.id);
    if (scorePerdant) {
      const nouveauScore = Math.max(0, scorePerdant.points_totaux - mise);
      await db.supabase
        .from("scores")
        .update({ points_totaux: nouveauScore })
        .eq("id", scorePerdant.id);
    }

    // Mettre à jour les progressions
    await mettreAJourProgression(gagnant.id, duel.groupe.id, true);
    await mettreAJourProgression(perdant.id, duel.groupe.id, false);
  }

  // Mettre à jour le duel en BDD
  await db.supabase
    .from("duels")
    .update({
      statut: "termine",
      score_joueur_1: s1.points,
      score_joueur_2: s2.points,
      id_gagnant: gagnant ? gagnant.id : null,
    })
    .eq("id", duel.duel.id);

  return {
    joueur1: { ...duel.joueur1, score: s1 },
    joueur2: { ...duel.joueur2, score: s2 },
    gagnant,
    perdant,
    egalite,
    mise,
  };
}

// ============================================
// PROGRESSIONS (streaks)
// ============================================

async function mettreAJourProgression(idJoueur, idGroupe, victoire) {
  const { data: prog } = await db.supabase
    .from("progressions")
    .select("*")
    .eq("id_joueur", idJoueur)
    .eq("id_groupe", idGroupe)
    .single();

  const aujourdhui = new Date().toISOString().split("T")[0];

  if (prog) {
    const miseAJour = {
      duels_gagnes: prog.duels_gagnes + (victoire ? 1 : 0),
      duels_perdus: prog.duels_perdus + (victoire ? 0 : 1),
      mis_a_jour_le: new Date().toISOString(),
    };

    if (victoire) {
      miseAJour.streak_actuelle = prog.streak_actuelle + 1;
      if (miseAJour.streak_actuelle > prog.meilleure_streak) {
        miseAJour.meilleure_streak = miseAJour.streak_actuelle;
      }
    } else {
      miseAJour.streak_actuelle = 0;
    }

    // Jours consécutifs
    if (prog.dernier_jour_joue) {
      const hier = new Date();
      hier.setDate(hier.getDate() - 1);
      const hierStr = hier.toISOString().split("T")[0];

      if (prog.dernier_jour_joue === aujourdhui) {
        // Même jour, rien à changer
      } else if (prog.dernier_jour_joue === hierStr) {
        miseAJour.jours_consecutifs = prog.jours_consecutifs + 1;
      } else {
        miseAJour.jours_consecutifs = 1;
      }
    } else {
      miseAJour.jours_consecutifs = 1;
    }
    miseAJour.dernier_jour_joue = aujourdhui;

    await db.supabase
      .from("progressions")
      .update(miseAJour)
      .eq("id", prog.id);
  } else {
    await db.supabase.from("progressions").insert({
      id_joueur: idJoueur,
      id_groupe: idGroupe,
      streak_actuelle: victoire ? 1 : 0,
      meilleure_streak: victoire ? 1 : 0,
      duels_gagnes: victoire ? 1 : 0,
      duels_perdus: victoire ? 0 : 1,
      jours_consecutifs: 1,
      dernier_jour_joue: aujourdhui,
    });
  }
}

/**
 * Récupère la progression d'un joueur dans un groupe.
 */
async function getProgression(idJoueur, idGroupe) {
  const { data } = await db.supabase
    .from("progressions")
    .select("*")
    .eq("id_joueur", idJoueur)
    .eq("id_groupe", idGroupe)
    .single();
  return data;
}

module.exports = {
  trouverAdversaire,
  creerDuel,
  accepterDuel,
  refuserDuel,
  aDuelEnCours,
  getDuelEnCours,
  traiterReponseDuel,
  questionSuivanteDuel,
  terminerDuel,
  getProgression,
};
