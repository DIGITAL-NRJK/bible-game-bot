// ============================================
// BIBLE GAME BOT — UX améliorée
// Countdown, feedback temps réel, joueur rapide,
// barre progression, DM résumé, bouton rejouer,
// anti-spam, timeout duel
// ============================================

const { Bot, InlineKeyboard } = require("grammy");
require("dotenv").config();

const db = require("./database.js");
const engine = require("./game-engine.js");
const duels = require("./duel-manager.js");
const { verifierCouvrefeu, fuseauValide } = require("./couvre-feu.js");

const bot = new Bot(process.env.BOT_TOKEN);

const NOMS_NIVEAUX = { 1: "🟢 Facile", 2: "🟡 Intermédiaire", 3: "🔴 Difficile", boss: "👑 Boss" };
const NOMS_MODES = { qcm: "📝 QCM", devinette: "🔎 Devinette", memorisation: "🧠 Mémorisation" };

function formatTexte(question) {
  let msg = "";
  if (question.texte_contexte) msg += `\n📖 ${question.reference_biblique || ""}\n« ${question.texte_contexte} »`;
  else if (question.reference_biblique) msg += `\n📖 ${question.reference_biblique}`;
  if (question.lien_bible) msg += `\n🔗 Lire en S21 : ${question.lien_bible}`;
  return msg;
}

// Envoyer un résumé en DM à chaque participant
async function envoyerResumeDM(classement, typeJeu, niveau) {
  const nomMode = NOMS_MODES[typeJeu] || typeJeu;
  const nomNiv = NOMS_NIVEAUX[niveau] || NOMS_NIVEAUX[parseInt(niveau)] || "";

  for (let i = 0; i < classement.length; i++) {
    const e = classement[i];
    const rang = i + 1;
    const pct = e.total > 0 ? Math.round((e.bonnes / e.total) * 100) : 0;

    let msg = `📊 Résumé de ta partie\n\n`;
    msg += `${nomMode} ${nomNiv}\n`;
    msg += `🏅 Position : ${rang}/${classement.length}\n`;
    msg += `⭐ Points gagnés : ${e.points}\n`;
    msg += `✅ Bonnes réponses : ${e.bonnes}/${e.total} (${pct}%)\n`;

    try { await bot.api.sendMessage(e.idTelegram, msg); } catch (err) { /* Le joueur n'a pas démarré le bot en DM */ }
  }
}

// ============================================
// /bible — Menu principal
// ============================================
bot.command("bible", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Ce bot fonctionne dans les groupes !"); return; }

  // Anti-spam
  const spam = engine.verifierAntiSpam(ctx.chat.id);
  if (!spam.ok) { await ctx.reply(`⏳ Attends ${spam.reste}s avant de relancer une partie.`); return; }

  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  if (!groupe) return;
  const cf = verifierCouvrefeu(groupe);
  if (!cf.autorise) { await ctx.reply(cf.message); return; }
  if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) { await ctx.reply("⚠️ Une partie est déjà en cours !"); return; }

  const kb = new InlineKeyboard()
    .text("📝 QCM", "mode|qcm").text("🔎 Devinette", "mode|devinette").row()
    .text("🧠 Mémorisation", "mode|memorisation").text("🎲 Duel aléatoire", "mode|duel_random");

  await ctx.reply("📖 Choisis un mode de jeu :", { reply_markup: kb });
});

// ============================================
// Commandes utilitaires
// ============================================

bot.command("start", async (ctx) => {
  await ctx.reply("👋 Bienvenue !\nTape /bible pour jouer.\n/profil · /classement · /help");
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "📖 Aide\n\n/bible → mode → niveau → lobby 15s → partie !\n\n" +
    "🎮 QCM · Devinette · Mémorisation · Duel\n" +
    "📊 🟢 Facile · 🟡 Moyen · 🔴 Difficile · 👑 Boss\n\n" +
    "Le Boss = questions dures + timer réduit à 8s !"
  );
});

bot.command("profil", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!j || !g) return;
  const sc = await db.getScore(j.id, g.id);
  const pr = await duels.getProgression(j.id, g.id);
  const pts = sc ? sc.points_totaux : 0;
  const prec = sc && sc.total_reponses > 0 ? Math.round((sc.bonnes_reponses / sc.total_reponses) * 100) : 0;
  let msg = `👤 ${ctx.from.first_name}\n\n${db.getTitre(pts)}\n🏆 ${pts} pts`;
  if (sc) msg += ` · ${prec}% de réussite`;
  if (pr) msg += `\n⚔️ ${pr.duels_gagnes}W/${pr.duels_perdus}L · 🔥 Série ${pr.streak_actuelle} (max ${pr.meilleure_streak})`;
  await ctx.reply(msg);
});

bot.command("score", async (ctx) => {
  if (ctx.chat.type === "private") return;
  const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!j || !g) return;
  const sc = await db.getScore(j.id, g.id);
  if (!sc) { await ctx.reply("Tape /bible pour jouer !"); return; }
  await ctx.reply(`${db.getTitre(sc.points_totaux)} — ${sc.points_totaux} pts`);
});

bot.command("classement", async (ctx) => {
  if (ctx.chat.type === "private") return;
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!g) return;
  const cl = await db.getClassement(g.id);
  if (cl.length === 0) { await ctx.reply("Personne n'a joué !"); return; }
  const med = ["🥇", "🥈", "🥉"];
  let msg = `🏆 Classement\n\n`;
  cl.forEach((e, i) => { msg += `${med[i] || `${i + 1}.`} ${e.pseudo} — ${e.points} pts\n`; });
  await ctx.reply(msg);
});

bot.command("config", async (ctx) => {
  if (ctx.chat.type === "private") return;
  try { const m = await bot.api.getChatMember(ctx.chat.id, ctx.from.id); if (!["creator", "administrator"].includes(m.status)) { await ctx.reply("⚠️ Admins."); return; } } catch (e) { return; }
  const args = ctx.message.text.split(" ").slice(1);
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  if (args.length < 2) { await ctx.reply(`⚙️ ${g.heure_ouverture || "06:00"} — ${g.heure_fermeture || "22:00"} (${g.fuseau_horaire || "Africa/Douala"})\n/config HH:MM HH:MM · /config fuseau Zone`); return; }
  if (args[0] === "fuseau") { if (!fuseauValide(args[1])) { await ctx.reply("❌ Fuseau inconnu. Exemple : Europe/Paris"); return; } await db.supabase.from("groupes").update({ fuseau_horaire: args[1] }).eq("id_telegram", ctx.chat.id); await ctx.reply(`✅ ${args[1]}`); return; }
  const fmt = /^([01]\d|2[0-3]):[0-5]\d$/;
  if (!fmt.test(args[0]) || !fmt.test(args[1])) { await ctx.reply("❌ /config 18:00 21:00"); return; }
  await db.supabase.from("groupes").update({ heure_ouverture: args[0], heure_fermeture: args[1] }).eq("id_telegram", ctx.chat.id);
  await ctx.reply(`✅ ${args[0]} — ${args[1]}`);
});

bot.command("duel", async (ctx) => {
  if (ctx.chat.type === "private") return;
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  const j1 = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  if (!g || !j1) return;
  const cf = verifierCouvrefeu(g);
  if (!cf.autorise) { await ctx.reply(cf.message); return; }
  if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) { await ctx.reply("⚠️ Partie en cours !"); return; }
  const args = ctx.message.text.split(" ").slice(1);
  let j2 = null;
  if (args.length === 0 || args[0] === "random") {
    j2 = await duels.trouverAdversaire(g.id, j1.id);
    if (!j2) { await ctx.reply("😕 Aucun adversaire."); return; }
  } else {
    const ent = (ctx.message.entities || []).find((e) => e.type === "text_mention");
    if (ent) j2 = await db.trouverOuCreerJoueur(ent.user.id, ent.user.first_name);
    else { await ctx.reply("/duel random ou /duel [mention]"); return; }
  }
  if (!j2 || j1.id === j2.id) { await ctx.reply("Joueur invalide."); return; }
  const res = await duels.creerDuel(g, j1, j2, 10);
  if (res.erreur) { await ctx.reply(`❌ ${res.erreur}`); return; }
  const kb = new InlineKeyboard().text("⚔️ Accepter", `da|${res.duel.id}`).text("🚫 Refuser", `dr|${res.duel.id}`);
  await ctx.reply(`⚔️ ${j1.pseudo} défie ${j2.pseudo} !\n💰 10 pts · ⏱️ 15s/question\n\n${j2.pseudo}, tu acceptes ?`, { reply_markup: kb });
});

// ============================================
// CALLBACKS
// ============================================

bot.on("callback_query:data", async (ctx) => {
  let d = ctx.callbackQuery.data;

  // === REJOUER (redirige vers level) ===
  if (d.startsWith("rejouer|")) {
    const [_, mode, niveau] = d.split("|");
    d = `level|${mode}|${niveau}`;
  }

  // === RETOUR MENU ===
  if (d === "retour_menu") {
    if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) {
      await ctx.answerCallbackQuery({ text: "Partie en cours !" }); return;
    }
    await ctx.answerCallbackQuery();
    const kb = new InlineKeyboard()
      .text("📝 QCM", "mode|qcm").text("🔎 Devinette", "mode|devinette").row()
      .text("🧠 Mémorisation", "mode|memorisation").text("🎲 Duel aléatoire", "mode|duel_random");
    await ctx.editMessageText("📖 Choisis un mode de jeu :", { reply_markup: kb });
    return;
  }

  // === MODE ===
  if (d.startsWith("mode|")) {
    const mode = d.split("|")[1];

    if (mode === "duel_random") {
      const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
      const j1 = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
      if (!g || !j1) return;
      if (!verifierCouvrefeu(g).autorise) { await ctx.answerCallbackQuery({ text: "🌙 Couvre-feu en cours." }); return; }
      const j2 = await duels.trouverAdversaire(g.id, j1.id);
      if (!j2) { await ctx.answerCallbackQuery({ text: "Aucun adversaire." }); await ctx.editMessageText("😕 Personne disponible."); return; }
      await ctx.answerCallbackQuery({ text: "Défi lancé !" });
      const res = await duels.creerDuel(g, j1, j2, 10);
      if (res.erreur) { await ctx.editMessageText(`❌ ${res.erreur}`); return; }
      const kb = new InlineKeyboard().text("⚔️ Accepter", `da|${res.duel.id}`).text("🚫 Refuser", `dr|${res.duel.id}`);
      await ctx.editMessageText(`⚔️ ${j1.pseudo} défie ${j2.pseudo} !\n💰 10 pts · ⏱️ 15s/question\n\n${j2.pseudo}, tu acceptes ?`, { reply_markup: kb });
      return;
    }

    await ctx.answerCallbackQuery();
    const nm = NOMS_MODES[mode] || mode;
    const kb = new InlineKeyboard()
      .text("🟢 Facile", `level|${mode}|1`).text("🟡 Moyen", `level|${mode}|2`).row()
      .text("🔴 Difficile", `level|${mode}|3`).text("👑 Boss", `level|${mode}|boss`);
    await ctx.editMessageText(`${nm} — Choisis le niveau :`, { reply_markup: kb });
    return;
  }

  // === NIVEAU → LOBBY ===
  if (d.startsWith("level|")) {
    const parts = d.split("|");
    const mode = parts[1], niveau = parts[2];
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
    const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!g || !j) return;
    const cf = verifierCouvrefeu(g);
    if (!cf.autorise) { await ctx.answerCallbackQuery({ text: "🌙 Couvre-feu en cours." }); return; }
    if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) { await ctx.answerCallbackQuery({ text: "Partie en cours !" }); return; }
    await ctx.answerCallbackQuery({ text: "Lobby ouvert !" });

    const nm = NOMS_MODES[mode] || mode;
    const nn = NOMS_NIVEAUX[niveau] || NOMS_NIVEAUX[parseInt(niveau)] || "";
    const timerSec = engine.getTimerAffichage(niveau);

    // Créer le lobby avec countdown
    engine.creerLobby(ctx.chat.id, g, mode, niveau, j,
      // Countdown callback
      (texte, nbJoueurs) => {
        bot.api.sendMessage(ctx.chat.id, `${texte} (${nbJoueurs} joueur${nbJoueurs > 1 ? "s" : ""})`).catch(() => {});
      },
      // Lobby fermé → lancer
      async (participants) => {
        const noms = participants.map((p) => p.pseudo).join(", ");
        const pMap = new Map(participants.map((p) => [p.joueur.id_telegram, p]));

        await bot.api.sendMessage(ctx.chat.id, `🚀 ${participants.length} joueur${participants.length > 1 ? "s" : ""} : ${noms}\n⏱️ ${timerSec}s par question · C'est parti !`);

        if (mode === "qcm") {
          await engine.lancerPartieQCM(ctx.chat.id, g, pMap, niveau,
            // Envoyer question
            (q, num, total, timer) => {
              const kb = new InlineKeyboard();
              q.options.forEach((o, i) => { kb.text(o, `qr|${num}|${i}`); if (i % 2 === 1) kb.row(); });
              const barre = engine.barreProgression(num, total);
              bot.api.sendMessage(ctx.chat.id, `${barre} ⏱️${timer}s\n\n❓ ${q.contenu}`, { reply_markup: kb });
            },
            // Résultat entre questions
            (q, rapide, nbRepondu) => {
              let msg = `✅ ${q.reponse_correcte}`;
              if (rapide) msg += `\n⚡ Le plus rapide : ${rapide.pseudo} (${(rapide.tempsMs / 1000).toFixed(1)}s, +${rapide.points})`;
              msg += formatTexte(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            // Fin de partie
            (classement, erreur, typeJeu, niv) => envoyerFinPartie(ctx.chat.id, classement, erreur, typeJeu, niv)
          );
        }

        if (mode === "devinette") {
          await engine.lancerPartieDevinette(ctx.chat.id, g, pMap, niveau,
            (texte) => { bot.api.sendMessage(ctx.chat.id, texte).catch(() => {}); },
            (q, gagnant) => {
              let msg = `⏰ Personne n'a trouvé ! C'était : ${q.reponse_correcte}`;
              msg += formatTexte(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            (classement, erreur, typeJeu, niv) => envoyerFinPartie(ctx.chat.id, classement, erreur, typeJeu, niv)
          );
        }

        if (mode === "memorisation") {
          await engine.lancerPartieMemo(ctx.chat.id, g, pMap, niveau,
            (q, versetATrous, num, total, nbMots, timer) => {
              const barre = engine.barreProgression(num, total);
              bot.api.sendMessage(ctx.chat.id, `🧠 ${barre} ⏱️${timer}s\n📖 ${q.reference_biblique || ""}\n\n${versetATrous}\n\n💬 ${nbMots} mot${nbMots > 1 ? "s" : ""} à trouver !`);
            },
            (q, gagnant) => {
              let msg = `⏰ Réponse : ${q.reponse_correcte.split(",").join(", ")}`;
              msg += formatTexte(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            (classement, erreur, typeJeu, niv) => envoyerFinPartie(ctx.chat.id, classement, erreur, typeJeu, niv)
          );
        }
      },
      // Pas assez de joueurs
      () => { bot.api.sendMessage(ctx.chat.id, "😕 Personne ne s'est inscrit."); }
    );

    const kb = new InlineKeyboard().text("✋ Participer", "lobby|join");
    // Éditer ou envoyer un nouveau message
    try {
      await ctx.editMessageText(`${nm} ${nn}\n\n✋ ${j.pseudo}\n\n⏱️ 15s pour rejoindre...`, { reply_markup: kb });
    } catch (e) {
      await bot.api.sendMessage(ctx.chat.id, `${nm} ${nn}\n\n✋ ${j.pseudo}\n\n⏱️ 15s pour rejoindre...`, { reply_markup: kb });
    }
    return;
  }

  // === LOBBY JOIN ===
  if (d === "lobby|join") {
    const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!j) return;
    const res = engine.rejoindrePartie(ctx.chat.id, ctx.from.id, j);
    if (!res.inscrit) { await ctx.answerCallbackQuery({ text: res.raison }); return; }
    await ctx.answerCallbackQuery({ text: `✅ (${res.total} joueurs)` });

    const p = engine.getPartieActive(ctx.chat.id);
    if (p && p.phase === "lobby") {
      const noms = Array.from(p.participants.values()).map((x) => x.pseudo).join(", ");
      const nm = NOMS_MODES[p.typeJeu] || p.typeJeu;
      const nn = NOMS_NIVEAUX[p.niveau] || NOMS_NIVEAUX[parseInt(p.niveau)] || "";
      const kb = new InlineKeyboard().text("✋ Participer", "lobby|join");
      try { await ctx.editMessageText(`${nm} ${nn}\n\n✋ (${p.participants.size}) ${noms}\n\n⏱️ Inscriptions...`, { reply_markup: kb }); } catch (e) {}
    }
    return;
  }

  // === QCM RÉPONSE ===
  if (d.startsWith("qr|")) {
    const [, numero, idx] = d.split("|");
    const res = engine.traiterReponseQCM(ctx.chat.id, ctx.from.id, numero, idx);
    if (!res) { await ctx.answerCallbackQuery({ text: "Pas de partie." }); return; }
    if (res.expiree) { await ctx.answerCallbackQuery({ text: "Question terminée." }); return; }
    if (res.pasInscrit) { await ctx.answerCallbackQuery({ text: "Tu n'es pas inscrit !" }); return; }
    if (res.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Déjà répondu !" }); return; }

    const ts = (res.tempsMs / 1000).toFixed(1);
    // Feedback avec compteur temps réel
    const feedback = res.estCorrecte
      ? `✅ +${res.points} (${ts}s) · ${res.nbRepondu}/${res.nbTotal} ont répondu`
      : `❌ C'était ${res.bonneReponse}`;
    await ctx.answerCallbackQuery({ text: feedback });

    if (res.tousRepondu) engine.avancerSiTousRepondu(ctx.chat.id);
    return;
  }

  // === DUEL ACCEPTER ===
  if (d.startsWith("da|")) {
    const id = d.split("|")[1];
    const res = await duels.accepterDuel(id, ctx.from.id);
    if (!res) { await ctx.answerCallbackQuery({ text: "Expiré." }); return; }
    if (res.interdit) { await ctx.answerCallbackQuery({ text: "Ce défi ne t'est pas adressé." }); return; }
    if (res.occupe) { await ctx.answerCallbackQuery({ text: "Un duel est déjà en cours." }); return; }
    await ctx.answerCallbackQuery({ text: "⚔️ Accepté !" });
    const q = res.premiereQuestion;
    const kb = new InlineKeyboard();
    q.options.forEach((o, i) => { kb.text(o, `dp|1|${i}`); if (i % 2 === 1) kb.row(); });
    await ctx.editMessageText(`⚔️ ${res.joueur1.pseudo} vs ${res.joueur2.pseudo}\n⏱️ 15s/question\n\nQ1/${res.totalQuestions} : ${q.contenu}`, { reply_markup: kb });

    // Démarrer le timer auto pour cette question
    duels.demarrerTimerQuestion(ctx.chat.id, async () => {
      await avancerDuelAuto(ctx.chat.id);
    });
    return;
  }

  // === DUEL REFUSER ===
  if (d.startsWith("dr|")) {
    const id = d.split("|")[1];
    const res = await duels.refuserDuel(id, ctx.from.id);
    if (!res) { await ctx.answerCallbackQuery({ text: "Expiré." }); return; }
    if (res.interdit) { await ctx.answerCallbackQuery({ text: "Ce défi ne t'est pas adressé." }); return; }
    await ctx.answerCallbackQuery({ text: "Refusé." });
    await ctx.editMessageText(`🚫 ${res.joueur2.pseudo} a refusé.`);
    return;
  }

  // === DUEL RÉPONSE ===
  if (d.startsWith("dp|")) {
    const [, numero, idx] = d.split("|");
    const res = duels.traiterReponseDuel(ctx.chat.id, ctx.from.id, numero, idx);
    if (!res) { await ctx.answerCallbackQuery({ text: "Pas de duel." }); return; }
    if (res.expiree) { await ctx.answerCallbackQuery({ text: "Question terminée." }); return; }
    if (res.pasJoueur) { await ctx.answerCallbackQuery({ text: "Pas ton duel !" }); return; }
    if (res.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Déjà répondu !" }); return; }
    await ctx.answerCallbackQuery({ text: res.estCorrecte ? `✅ +${res.points}` : "❌" });

    if (res.tousRepondu) {
      await avancerDuelAuto(ctx.chat.id);
    }
    return;
  }
});

// Avancer le duel (question suivante ou fin)
async function avancerDuelAuto(chatId) {
  const suite = duels.questionSuivanteDuel(chatId);
  if (suite) {
    const q = suite.question;
    const kb = new InlineKeyboard();
    q.options.forEach((o, i) => { kb.text(o, `dp|${suite.numero}|${i}`); if (i % 2 === 1) kb.row(); });
    await bot.api.sendMessage(chatId, `Q${suite.numero}/${suite.total} ⏱️15s\n❓ ${q.contenu}`, { reply_markup: kb });

    duels.demarrerTimerQuestion(chatId, async () => {
      await avancerDuelAuto(chatId);
    });
  } else {
    const fin = await duels.terminerDuel(chatId);
    if (!fin) return;
    let msg = `⚔️ FIN !\n\n${fin.joueur1.pseudo} : ${fin.joueur1.score.points} pts (${fin.joueur1.score.bonnes}/3)\n${fin.joueur2.pseudo} : ${fin.joueur2.score.points} pts (${fin.joueur2.score.bonnes}/3)\n\n`;
    msg += fin.egalite ? "🤝 Égalité !" : `🏆 ${fin.gagnant.pseudo} gagne ${fin.mise} pts !`;
    const kb = new InlineKeyboard().text("🎲 Revanche", "mode|duel_random");
    await bot.api.sendMessage(chatId, msg, { reply_markup: kb });
  }
}

// Fin de partie avec classement + bouton rejouer + DM
async function envoyerFinPartie(chatId, classement, erreur, typeJeu, niveau) {
  if (!classement) {
    bot.api.sendMessage(chatId, `❌ ${erreur || "Erreur inconnue."}`);
    return;
  }

  const med = ["🥇", "🥈", "🥉"];
  let msg = "🏁 PARTIE TERMINÉE !\n\n";
  classement.forEach((e, i) => {
    const pct = e.total > 0 ? Math.round((e.bonnes / e.total) * 100) : 0;
    msg += `${med[i] || `${i + 1}.`} ${e.pseudo} — ${e.points} pts (${pct}%)\n`;
  });

  // Bouton rejouer avec le même mode et niveau
  const kb = new InlineKeyboard();
  if (typeJeu && niveau) {
    const nm = NOMS_MODES[typeJeu] || typeJeu;
    kb.text(`🔄 Rejouer ${nm}`, `rejouer|${typeJeu}|${niveau}`);
    kb.text("📖 Autre mode", "retour_menu");
  }

  await bot.api.sendMessage(chatId, msg, { reply_markup: kb });

  // Envoyer les résumés en DM
  envoyerResumeDM(classement, typeJeu, niveau).catch(() => {});
}

// === Retour au menu ===
// (géré dans le callback handler via "retour_menu" → on renvoie simplement le menu)

// ============================================
// Messages texte — Devinettes + Mémorisation
// ============================================

bot.on("message:text", async (ctx) => {
  if (ctx.message.text.startsWith("/")) return;
  if (ctx.chat.type === "private") return;

  const p = engine.getPartieActive(ctx.chat.id);
  if (!p || p.phase !== "en_cours") return;

  const pseudo = ctx.from.first_name || "Joueur";

  if (p.typeJeu === "qui_suis_je") {
    const res = engine.verifierReponseDevinette(ctx.chat.id, ctx.from.id, ctx.message.text);
    if (!res || !res.correct) return;

    const j = await db.trouverOuCreerJoueur(ctx.from.id, pseudo);
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
    if (j && g) await db.enregistrerReponse(j.id, g.id, res.question.id, res.reponseCorrecte, true, res.tempsMs, res.points);

    let msg = `🎉 ${pseudo} a trouvé : ${res.reponseCorrecte} !\n⚡ ${res.indicesUtilises}/${res.totalIndices} indices · +${res.points} pts`;
    msg += formatTexte(res.question);
    await ctx.reply(msg);
    return;
  }

  if (p.typeJeu === "memorisation") {
    const res = engine.verifierReponseMemo(ctx.chat.id, ctx.from.id, ctx.message.text);
    if (!res || !res.correct) return;

    const j = await db.trouverOuCreerJoueur(ctx.from.id, pseudo);
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
    if (j && g) await db.enregistrerReponse(j.id, g.id, res.question.id, res.reponseCorrecte, true, res.tempsMs, res.points);

    let msg = `🧠 ${pseudo} a complété le verset ! (${(res.tempsMs / 1000).toFixed(1)}s)\n⭐ +${res.points} pts`;
    msg += formatTexte(res.question);
    await ctx.reply(msg);
    return;
  }
});

// ============================================
// Erreurs + nettoyage
// ============================================
bot.catch((err) => { console.error("Erreur :", err.message); });
setInterval(() => { engine.nettoyerSessionsExpirees().catch(console.error); }, 60000);

bot.start();
console.log("🤖 Bot v4 — UX améliorée !");