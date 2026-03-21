// ============================================
// BIBLE GAME BOT — /bible menu + lobby + parties
// ============================================

const { Bot, InlineKeyboard } = require("grammy");
require("dotenv").config();

const db = require("./database.js");
const engine = require("./game-engine.js");
const duels = require("./duel-manager.js");
const { verifierCouvrefeu } = require("./couvre-feu.js");

const bot = new Bot(process.env.BOT_TOKEN);

// ============================================
// COMMANDE PRINCIPALE : /bible
// ============================================

bot.command("bible", async (ctx) => {
  if (ctx.chat.type === "private") {
    await ctx.reply("Ce bot fonctionne dans les groupes !");
    return;
  }

  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  if (!groupe) return;

  const couvrefeu = verifierCouvrefeu(groupe);
  if (!couvrefeu.autorise) {
    await ctx.reply(couvrefeu.message);
    return;
  }

  if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) {
    await ctx.reply("⚠️ Une partie est déjà en cours ! Attends qu'elle se termine.");
    return;
  }

  const clavier = new InlineKeyboard()
    .text("📝 QCM rapide", "menu|qcm")
    .text("🔎 Devinette", "menu|devinette")
    .row()
    .text("⚔️ Duel", "menu|duel")
    .text("🎲 Duel aléatoire", "menu|duel_random");

  await ctx.reply(
    "📖 Choisis un mode de jeu :",
    { reply_markup: clavier }
  );
});

// ============================================
// COMMANDES RACCOURCIS (gardées pour la compat)
// ============================================

bot.command("start", async (ctx) => {
  await ctx.reply(
    "👋 Bienvenue dans le Bible Quiz Bot !\n\n" +
      "Tape /bible pour jouer !\n\n" +
      "Autres commandes :\n" +
      "  /profil — Ton profil\n" +
      "  /classement — Top 10\n" +
      "  /help — Aide"
  );
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "📖 Bible Quiz Bot — Aide\n\n" +
      "Tape /bible pour ouvrir le menu de jeu.\n\n" +
      "🎮 Modes :\n" +
      "  QCM rapide — 5 questions, 12s chacune\n" +
      "  Devinette — Indices progressifs\n" +
      "  Duel — Défi 1v1 en 3 questions\n" +
      "  Duel aléatoire — Adversaire au hasard\n\n" +
      "📋 Comment ça marche :\n" +
      "  1. Quelqu'un tape /bible et choisit un mode\n" +
      "  2. Les joueurs ont 15s pour cliquer Participer\n" +
      "  3. Les questions s'enchaînent automatiquement\n" +
      "  4. Le classement de la partie s'affiche à la fin\n\n" +
      "⏱️ Points : plus tu es rapide, plus tu gagnes !"
  );
});

bot.command("profil", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const joueur = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!joueur || !groupe) return;

  const score = await db.getScore(joueur.id, groupe.id);
  const prog = await duels.getProgression(joueur.id, groupe.id);
  const points = score ? score.points_totaux : 0;
  const titre = db.getTitre(points);
  const precision = score && score.total_reponses > 0 ? Math.round((score.bonnes_reponses / score.total_reponses) * 100) : 0;

  let msg = `👤 ${ctx.from.first_name}\n\n${titre}\n🏆 ${points} pts\n`;
  if (score) msg += `✅ ${score.bonnes_reponses}/${score.total_reponses} (${precision}%)\n`;
  if (prog) {
    msg += `\n⚔️ Duels : ${prog.duels_gagnes}W / ${prog.duels_perdus}L\n`;
    msg += `🔥 Série : ${prog.streak_actuelle} (record : ${prog.meilleure_streak})\n`;
    msg += `📅 Jours consécutifs : ${prog.jours_consecutifs}`;
  }
  await ctx.reply(msg);
});

bot.command("score", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const joueur = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!joueur || !groupe) return;
  const score = await db.getScore(joueur.id, groupe.id);
  if (!score) { await ctx.reply("Pas encore de score ! Tape /bible pour jouer."); return; }
  await ctx.reply(`${db.getTitre(score.points_totaux)} — ${score.points_totaux} pts`);
});

bot.command("classement", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!groupe) return;
  const classement = await db.getClassement(groupe.id);
  if (classement.length === 0) { await ctx.reply("Personne n'a encore joué ! Tape /bible."); return; }
  const med = ["🥇", "🥈", "🥉"];
  let msg = `🏆 Classement — ${ctx.chat.title || "Groupe"}\n\n`;
  classement.forEach((e, i) => {
    const prec = e.total > 0 ? Math.round((e.bonnes / e.total) * 100) : 0;
    msg += `${med[i] || `${i + 1}.`} ${e.pseudo} — ${e.points} pts (${prec}%)\n`;
  });
  await ctx.reply(msg);
});

bot.command("config", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  try {
    const m = await bot.api.getChatMember(ctx.chat.id, ctx.from.id);
    if (!["creator", "administrator"].includes(m.status)) { await ctx.reply("⚠️ Admins uniquement."); return; }
  } catch (e) { return; }

  const args = ctx.message.text.split(" ").slice(1);
  if (args.length < 2) {
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
    await ctx.reply(`⚙️ Config :\n🕐 ${g.heure_ouverture || "06:00"} — ${g.heure_fermeture || "22:00"}\n🌍 ${g.fuseau_horaire || "Africa/Douala"}\n\nModifier : /config 18:00 21:00\nFuseau : /config fuseau Africa/Lagos`);
    return;
  }
  if (args[0] === "fuseau" && args[1]) {
    await db.supabase.from("groupes").update({ fuseau_horaire: args[1] }).eq("id_telegram", ctx.chat.id);
    await ctx.reply(`✅ Fuseau : ${args[1]}`);
    return;
  }
  const fmt = /^\d{2}:\d{2}$/;
  if (!fmt.test(args[0]) || !fmt.test(args[1])) { await ctx.reply("❌ Format : /config 18:00 21:00"); return; }
  await db.supabase.from("groupes").update({ heure_ouverture: args[0], heure_fermeture: args[1] }).eq("id_telegram", ctx.chat.id);
  await ctx.reply(`✅ Jeu autorisé de ${args[0]} à ${args[1]}`);
});

// ============================================
// CALLBACKS — Menu, Lobby, Jeu, Duels
// ============================================

bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;

  // ========== MENU : choix du mode ==========
  if (data.startsWith("menu|")) {
    const mode = data.split("|")[1];
    const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
    const joueur = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!groupe || !joueur) return;

    if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) {
      await ctx.answerCallbackQuery({ text: "Une partie est déjà en cours !" });
      return;
    }

    // --- QCM : ouvre un lobby ---
    if (mode === "qcm") {
      await ctx.answerCallbackQuery({ text: "QCM Rapide lancé !" });

      engine.creerLobby(
        ctx.chat.id, groupe, "qcm", joueur,
        // Quand le lobby ferme → lancer la partie
        async (participants) => {
          const noms = participants.map((p) => p.pseudo).join(", ");
          await bot.api.sendMessage(ctx.chat.id, `🚀 C'est parti ! ${participants.length} joueur(s) : ${noms}\n📝 5 questions, 12s chacune. Bonne chance !`);

          await engine.lancerPartieQCM(
            ctx.chat.id, groupe, new Map(participants.map((p) => [p.joueur.id_telegram, p])),
            // Envoyer une question
            (question, num, total) => {
              const clavier = new InlineKeyboard();
              question.options.forEach((opt, i) => {
                clavier.text(opt, `qrep|${i}`);
                if (i % 2 === 1) clavier.row();
              });
              const etoiles = "⭐".repeat(question.difficulte || 1);
              bot.api.sendMessage(ctx.chat.id, `${etoiles} Question ${num}/${total}\n❓ ${question.contenu}`, { reply_markup: clavier });
            },
            // Résultat entre questions
            (resultats, question) => {
              bot.api.sendMessage(ctx.chat.id, `✅ Réponse : ${question.reponse_correcte}${question.reference_biblique ? `\n📖 ${question.reference_biblique}` : ""}`);
            },
            // Fin de partie
            (classement) => {
              if (!classement) {
                bot.api.sendMessage(ctx.chat.id, "❌ Pas assez de questions en base.");
                return;
              }
              const med = ["🥇", "🥈", "🥉"];
              let msg = "🏁 PARTIE TERMINÉE !\n\n";
              classement.forEach((e, i) => {
                const r = med[i] || `${i + 1}.`;
                msg += `${r} ${e.pseudo} — ${e.points} pts (${e.bonnes}/${e.total})\n`;
              });
              msg += "\nTape /bible pour une nouvelle partie !";
              bot.api.sendMessage(ctx.chat.id, msg);
            }
          );
        },
        // Pas assez de joueurs
        () => {
          bot.api.sendMessage(ctx.chat.id, "😕 Personne ne s'est inscrit. Partie annulée.");
        }
      );

      const clavier = new InlineKeyboard().text("✋ Participer", "lobby|join");
      await ctx.editMessageText(
        `📝 QCM Rapide lancé par ${joueur.pseudo} !\n\n` +
          `✋ Participants : ${joueur.pseudo}\n\n` +
          `⏱️ 15 secondes pour s'inscrire...`,
        { reply_markup: clavier }
      );
      return;
    }

    // --- Devinette : pas de lobby, lance directement ---
    if (mode === "devinette") {
      await ctx.answerCallbackQuery({ text: "Devinette lancée !" });

      const resultat = await engine.lancerQuiSuisJe(
        ctx.chat.id, groupe,
        async (texte) => { try { await bot.api.sendMessage(ctx.chat.id, texte); } catch (e) {} },
        async (reponse, ref) => {
          let msg = `⏰ Temps écoulé ! La réponse était : ${reponse}`;
          if (ref) msg += `\n📖 ${ref}`;
          try { await bot.api.sendMessage(ctx.chat.id, msg); } catch (e) {}
        }
      );

      if (!resultat) {
        await ctx.editMessageText("❌ Aucune devinette trouvée.");
        return;
      }

      const etoiles = "⭐".repeat(resultat.question.difficulte || 1);
      await ctx.editMessageText(
        `${etoiles} 🔎 Qui suis-je ?\n\n` +
          `Indice 1/${resultat.totalIndices} : ${resultat.premierIndice}\n\n` +
          `💬 Tapez le nom du personnage dans le chat !`
      );
      return;
    }

    // --- Duel / Duel aléatoire ---
    if (mode === "duel" || mode === "duel_random") {
      let joueur2 = null;

      if (mode === "duel_random") {
        joueur2 = await duels.trouverAdversaire(groupe.id, joueur.id);
        if (!joueur2) {
          await ctx.answerCallbackQuery({ text: "Aucun adversaire disponible." });
          await ctx.editMessageText("😕 Aucun adversaire disponible. Il faut que d'autres joueurs aient joué !");
          return;
        }
      } else {
        await ctx.answerCallbackQuery({ text: "💡 Utilise /duel @mention pour défier quelqu'un." });
        await ctx.editMessageText("⚔️ Pour défier quelqu'un, utilise :\n  /duel random — Adversaire au hasard\n  /duel [mention] — Défier une personne");
        return;
      }

      await ctx.answerCallbackQuery({ text: "Défi lancé !" });

      const resultat = await duels.creerDuel(groupe, joueur, joueur2, 10);
      if (resultat.erreur) {
        await ctx.editMessageText(`❌ ${resultat.erreur}`);
        return;
      }

      const clavier = new InlineKeyboard()
        .text("⚔️ Accepter", `duel_accept|${resultat.duel.id}`)
        .text("🚫 Refuser", `duel_refuse|${resultat.duel.id}`);

      await ctx.editMessageText(
        `⚔️ DÉFI !\n\n${joueur.pseudo} défie ${joueur2.pseudo} !\n💰 Mise : 10 pts | 📝 3 questions\n\n${joueur2.pseudo}, tu acceptes ?`,
        { reply_markup: clavier }
      );
      return;
    }
  }

  // ========== LOBBY : rejoindre ==========
  if (data === "lobby|join") {
    const joueur = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!joueur) return;

    const result = engine.rejoindrePartie(ctx.chat.id, ctx.from.id, joueur);

    if (!result.inscrit) {
      await ctx.answerCallbackQuery({ text: result.raison });
      return;
    }

    await ctx.answerCallbackQuery({ text: `✅ Inscrit ! (${result.total} joueurs)` });

    // Mettre à jour le message du lobby avec la liste des participants
    const partie = engine.getPartieActive(ctx.chat.id);
    if (partie && partie.phase === "lobby") {
      const noms = Array.from(partie.participants.values()).map((p) => p.pseudo).join(", ");
      const clavier = new InlineKeyboard().text("✋ Participer", "lobby|join");
      try {
        await ctx.editMessageText(
          `📝 QCM Rapide !\n\n✋ Participants (${partie.participants.size}) : ${noms}\n\n⏱️ Inscriptions en cours...`,
          { reply_markup: clavier }
        );
      } catch (e) {}
    }
    return;
  }

  // ========== QCM : réponse pendant une partie ==========
  if (data.startsWith("qrep|")) {
    const choixIndex = data.split("|")[1];
    const result = engine.traiterReponseQCM(ctx.chat.id, ctx.from.id, choixIndex);

    if (!result) { await ctx.answerCallbackQuery({ text: "Pas de partie en cours." }); return; }
    if (result.pasInscrit) { await ctx.answerCallbackQuery({ text: "Tu n'es pas inscrit à cette partie !" }); return; }
    if (result.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Tu as déjà répondu !" }); return; }

    if (result.estCorrecte) {
      const tempsS = (result.tempsMs / 1000).toFixed(1);
      await ctx.answerCallbackQuery({ text: `✅ +${result.points} pts (${tempsS}s)` });
    } else {
      await ctx.answerCallbackQuery({ text: `❌ Raté ! C'était ${result.bonneReponse}` });
    }

    // Si tous les inscrits ont répondu → question suivante immédiatement
    if (result.tousRepondu) {
      engine.avancerSiTousRepondu(ctx.chat.id);
    }
    return;
  }

  // ========== DUEL : accepter ==========
  if (data.startsWith("duel_accept|")) {
    const duelId = data.split("|")[1];
    const resultat = await duels.accepterDuel(duelId);
    if (!resultat) { await ctx.answerCallbackQuery({ text: "Duel expiré." }); return; }
    await ctx.answerCallbackQuery({ text: "⚔️ Duel accepté !" });

    const q = resultat.premiereQuestion;
    const clavier = new InlineKeyboard();
    q.options.forEach((opt, i) => { clavier.text(opt, `drep|${i}`); if (i % 2 === 1) clavier.row(); });

    await ctx.editMessageText(
      `⚔️ ${resultat.joueur1.pseudo} vs ${resultat.joueur2.pseudo}\n💰 ${resultat.pointsMises} pts\n\nQuestion 1/${resultat.totalQuestions} :\n❓ ${q.contenu}`,
      { reply_markup: clavier }
    );
    return;
  }

  // ========== DUEL : refuser ==========
  if (data.startsWith("duel_refuse|")) {
    const duelId = data.split("|")[1];
    const resultat = await duels.refuserDuel(duelId);
    if (!resultat) { await ctx.answerCallbackQuery({ text: "Duel expiré." }); return; }
    await ctx.answerCallbackQuery({ text: "Refusé." });
    await ctx.editMessageText(`🚫 ${resultat.joueur2.pseudo} a refusé le défi.`);
    return;
  }

  // ========== DUEL : réponse ==========
  if (data.startsWith("drep|")) {
    const choixIndex = data.split("|")[1];
    const result = duels.traiterReponseDuel(ctx.chat.id, ctx.from.id, choixIndex);

    if (!result) { await ctx.answerCallbackQuery({ text: "Pas de duel." }); return; }
    if (result.pasJoueur) { await ctx.answerCallbackQuery({ text: "Ce duel n'est pas pour toi !" }); return; }
    if (result.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Déjà répondu !" }); return; }

    await ctx.answerCallbackQuery({ text: result.estCorrecte ? `✅ +${result.points}` : "❌ Raté" });

    if (result.tousRepondu) {
      const suite = duels.questionSuivanteDuel(ctx.chat.id);
      if (suite) {
        const q = suite.question;
        const clavier = new InlineKeyboard();
        q.options.forEach((opt, i) => { clavier.text(opt, `drep|${i}`); if (i % 2 === 1) clavier.row(); });
        await bot.api.sendMessage(ctx.chat.id, `Question ${suite.numero}/${suite.total} :\n❓ ${q.contenu}`, { reply_markup: clavier });
      } else {
        const fin = await duels.terminerDuel(ctx.chat.id);
        if (!fin) return;
        const s1 = fin.joueur1.score, s2 = fin.joueur2.score;
        let msg = `⚔️ DUEL TERMINÉ !\n\n${fin.joueur1.pseudo} : ${s1.points} pts (${s1.bonnes}/3)\n${fin.joueur2.pseudo} : ${s2.points} pts (${s2.bonnes}/3)\n\n`;
        msg += fin.egalite ? "🤝 Égalité !" : `🏆 ${fin.gagnant.pseudo} gagne ${fin.mise} pts !`;
        await bot.api.sendMessage(ctx.chat.id, msg);
      }
    }
    return;
  }
});

// ============================================
// /duel commande directe (pour les mentions)
// ============================================

bot.command("duel", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  const joueur1 = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  if (!groupe || !joueur1) return;

  const couvrefeu = verifierCouvrefeu(groupe);
  if (!couvrefeu.autorise) { await ctx.reply(couvrefeu.message); return; }
  if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) {
    await ctx.reply("⚠️ Une partie est en cours !"); return;
  }

  const args = ctx.message.text.split(" ").slice(1);
  let joueur2 = null;

  if (args.length === 0 || args[0] === "random") {
    joueur2 = await duels.trouverAdversaire(groupe.id, joueur1.id);
    if (!joueur2) { await ctx.reply("😕 Aucun adversaire. D'autres doivent jouer d'abord !"); return; }
  } else {
    const entities = ctx.message.entities || [];
    const mention = entities.find((e) => e.type === "text_mention");
    if (mention) {
      joueur2 = await db.trouverOuCreerJoueur(mention.user.id, mention.user.first_name);
    } else {
      await ctx.reply("Usage : /duel random ou /duel [mention]"); return;
    }
  }

  if (!joueur2 || joueur1.id === joueur2.id) {
    await ctx.reply(joueur1.id === joueur2?.id ? "Tu ne peux pas te défier toi-même !" : "Joueur introuvable."); return;
  }

  const resultat = await duels.creerDuel(groupe, joueur1, joueur2, 10);
  if (resultat.erreur) { await ctx.reply(`❌ ${resultat.erreur}`); return; }

  const clavier = new InlineKeyboard()
    .text("⚔️ Accepter", `duel_accept|${resultat.duel.id}`)
    .text("🚫 Refuser", `duel_refuse|${resultat.duel.id}`);

  await ctx.reply(
    `⚔️ DÉFI !\n\n${joueur1.pseudo} défie ${joueur2.pseudo} !\n💰 Mise : 10 pts | 📝 3 questions\n\n${joueur2.pseudo}, tu acceptes ?`,
    { reply_markup: clavier }
  );
});

// ============================================
// Messages texte — Devinettes (TOUJOURS EN DERNIER)
// ============================================

bot.on("message:text", async (ctx) => {
  if (ctx.message.text.startsWith("/")) return;
  if (ctx.chat.type === "private") return;

  const partie = engine.getPartieActive(ctx.chat.id);
  if (!partie || partie.typeJeu !== "qui_suis_je") return;

  const resultat = engine.verifierReponseQuiSuisJe(ctx.chat.id, ctx.from.id, ctx.message.text);
  if (!resultat || !resultat.correct) return;

  const pseudo = ctx.from.first_name || "Joueur";
  const joueur = await db.trouverOuCreerJoueur(ctx.from.id, pseudo);
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");

  if (joueur && groupe) {
    await db.enregistrerReponse(
      joueur.id, groupe.id, resultat.question.id,
      resultat.reponseCorrecte, true, resultat.tempsMs, resultat.points, resultat.session?.id
    );
    const nouveauTotal = await db.mettreAJourScore(joueur.id, groupe.id, resultat.points, true);
    const titre = db.getTitre(nouveauTotal);
    const tempsS = (resultat.tempsMs / 1000).toFixed(1);

    await ctx.reply(
      `🎉 Bravo ${pseudo} ! C'est ${resultat.reponseCorrecte} !\n` +
        `🔎 ${resultat.indicesUtilises}/${resultat.totalIndices} indices (${tempsS}s)\n` +
        `⭐ +${resultat.points} pts | 🏆 ${nouveauTotal} pts (${titre})\n` +
        (resultat.reference ? `📖 ${resultat.reference}` : "")
    );
  }
});

// ============================================
// Erreurs + nettoyage
// ============================================

bot.catch((err) => { console.error("Erreur :", err.message); });
setInterval(() => { engine.nettoyerSessionsExpirees().catch(console.error); }, 60000);

bot.start();
console.log("🤖 Bot lancé — /bible pour jouer !");