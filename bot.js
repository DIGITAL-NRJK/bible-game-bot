// ============================================
// BIBLE GAME BOT — Menu /bible + niveaux + texte biblique + mémorisation
// ============================================

const { Bot, InlineKeyboard } = require("grammy");
require("dotenv").config();

const db = require("./database.js");
const engine = require("./game-engine.js");
const duels = require("./duel-manager.js");
const { verifierCouvrefeu } = require("./couvre-feu.js");

const bot = new Bot(process.env.BOT_TOKEN);

// Noms affichés pour chaque niveau
const NOMS_NIVEAUX = { 1: "🟢 Facile", 2: "🟡 Intermédiaire", 3: "🔴 Difficile", boss: "👑 Boss" };
const NOMS_MODES = { qcm: "📝 QCM", devinette: "🔎 Devinette", memorisation: "🧠 Mémorisation" };

// ============================================
// Formater le texte biblique après une réponse
// ============================================
function formatTexteApresReponse(question) {
  let msg = "";
  if (question.texte_contexte) {
    msg += `\n📖 ${question.reference_biblique || ""} (LSG)\n« ${question.texte_contexte} »`;
  } else if (question.reference_biblique) {
    msg += `\n📖 ${question.reference_biblique}`;
  }
  if (question.lien_bible) {
    msg += `\n🔗 Lire en S21 : ${question.lien_bible}`;
  }
  return msg;
}

// ============================================
// /bible — Menu principal
// ============================================
bot.command("bible", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Ce bot fonctionne dans les groupes !"); return; }
  const groupe = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  if (!groupe) return;
  const cf = verifierCouvrefeu(groupe);
  if (!cf.autorise) { await ctx.reply(cf.message); return; }
  if (engine.aPartieActive(ctx.chat.id) || duels.aDuelEnCours(ctx.chat.id)) {
    await ctx.reply("⚠️ Une partie est déjà en cours !"); return;
  }

  const clavier = new InlineKeyboard()
    .text("📝 QCM", "mode|qcm").text("🔎 Devinette", "mode|devinette").row()
    .text("🧠 Mémorisation", "mode|memorisation").text("🎲 Duel aléatoire", "mode|duel_random");

  await ctx.reply("📖 Choisis un mode de jeu :", { reply_markup: clavier });
});

// ============================================
// Commandes utilitaires (avant callback_query)
// ============================================

bot.command("start", async (ctx) => {
  await ctx.reply("👋 Bienvenue !\n\nTape /bible pour jouer.\n\n/profil — Ton profil\n/classement — Top 10\n/help — Aide");
});

bot.command("help", async (ctx) => {
  await ctx.reply(
    "📖 Aide\n\nTape /bible → choisis un mode → choisis un niveau → joue !\n\n" +
    "🎮 Modes :\n" +
    "  QCM — 5 questions à boutons\n" +
    "  Devinette — Indices progressifs, tape le nom\n" +
    "  Mémorisation — Verset à trous, tape les mots\n" +
    "  Duel — Affronte un joueur en 3 questions\n\n" +
    "📊 Niveaux :\n" +
    "  🟢 Facile | 🟡 Intermédiaire | 🔴 Difficile | 👑 Boss\n" +
    "  Boss = questions dures + timer réduit !\n\n" +
    "📖 Après chaque question, le texte biblique s'affiche\n" +
    "avec un lien pour lire en version Segond 21."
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
  let msg = `👤 ${ctx.from.first_name}\n\n${db.getTitre(pts)}\n🏆 ${pts} pts\n`;
  if (sc) msg += `✅ ${sc.bonnes_reponses}/${sc.total_reponses} (${prec}%)\n`;
  if (pr) msg += `\n⚔️ Duels : ${pr.duels_gagnes}W / ${pr.duels_perdus}L\n🔥 Série : ${pr.streak_actuelle} (record : ${pr.meilleure_streak})`;
  await ctx.reply(msg);
});

bot.command("score", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!j || !g) return;
  const sc = await db.getScore(j.id, g.id);
  if (!sc) { await ctx.reply("Tape /bible pour jouer !"); return; }
  await ctx.reply(`${db.getTitre(sc.points_totaux)} — ${sc.points_totaux} pts`);
});

bot.command("classement", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
  if (!g) return;
  const cl = await db.getClassement(g.id);
  if (cl.length === 0) { await ctx.reply("Personne n'a joué ! Tape /bible."); return; }
  const med = ["🥇", "🥈", "🥉"];
  let msg = `🏆 Classement\n\n`;
  cl.forEach((e, i) => { msg += `${med[i] || `${i + 1}.`} ${e.pseudo} — ${e.points} pts\n`; });
  await ctx.reply(msg);
});

bot.command("config", async (ctx) => {
  if (ctx.chat.type === "private") return;
  try {
    const m = await bot.api.getChatMember(ctx.chat.id, ctx.from.id);
    if (!["creator", "administrator"].includes(m.status)) { await ctx.reply("⚠️ Admins uniquement."); return; }
  } catch (e) { return; }
  const args = ctx.message.text.split(" ").slice(1);
  const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
  if (args.length < 2) {
    await ctx.reply(`⚙️ ${g.heure_ouverture || "06:00"} — ${g.heure_fermeture || "22:00"} (${g.fuseau_horaire || "Africa/Douala"})\n/config HH:MM HH:MM\n/config fuseau Africa/Lagos`);
    return;
  }
  if (args[0] === "fuseau") { await db.supabase.from("groupes").update({ fuseau_horaire: args[1] }).eq("id_telegram", ctx.chat.id); await ctx.reply(`✅ ${args[1]}`); return; }
  const fmt = /^\d{2}:\d{2}$/;
  if (!fmt.test(args[0]) || !fmt.test(args[1])) { await ctx.reply("❌ /config 18:00 21:00"); return; }
  await db.supabase.from("groupes").update({ heure_ouverture: args[0], heure_fermeture: args[1] }).eq("id_telegram", ctx.chat.id);
  await ctx.reply(`✅ ${args[0]} — ${args[1]}`);
});

bot.command("duel", async (ctx) => {
  if (ctx.chat.type === "private") { await ctx.reply("Dans un groupe !"); return; }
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
    if (!j2) { await ctx.reply("😕 Aucun adversaire. D'autres doivent jouer !"); return; }
  } else {
    const ent = (ctx.message.entities || []).find((e) => e.type === "text_mention");
    if (ent) j2 = await db.trouverOuCreerJoueur(ent.user.id, ent.user.first_name);
    else { await ctx.reply("/duel random ou /duel [mention]"); return; }
  }
  if (!j2 || j1.id === j2.id) { await ctx.reply("Joueur invalide."); return; }
  const res = await duels.creerDuel(g, j1, j2, 10);
  if (res.erreur) { await ctx.reply(`❌ ${res.erreur}`); return; }
  const kb = new InlineKeyboard().text("⚔️ Accepter", `da|${res.duel.id}`).text("🚫 Refuser", `dr|${res.duel.id}`);
  await ctx.reply(`⚔️ ${j1.pseudo} défie ${j2.pseudo} !\n💰 10 pts | 📝 3 questions\n\n${j2.pseudo}, tu acceptes ?`, { reply_markup: kb });
});

// ============================================
// CALLBACKS
// ============================================

bot.on("callback_query:data", async (ctx) => {
  const d = ctx.callbackQuery.data;

  // ========== ÉTAPE 1 : Choix du mode ==========
  if (d.startsWith("mode|")) {
    const mode = d.split("|")[1];

    // Duel aléatoire → pas de niveau, directement
    if (mode === "duel_random") {
      const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
      const j1 = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
      if (!g || !j1) return;
      const j2 = await duels.trouverAdversaire(g.id, j1.id);
      if (!j2) { await ctx.answerCallbackQuery({ text: "Aucun adversaire." }); await ctx.editMessageText("😕 Personne disponible."); return; }
      await ctx.answerCallbackQuery({ text: "Défi lancé !" });
      const res = await duels.creerDuel(g, j1, j2, 10);
      if (res.erreur) { await ctx.editMessageText(`❌ ${res.erreur}`); return; }
      const kb = new InlineKeyboard().text("⚔️ Accepter", `da|${res.duel.id}`).text("🚫 Refuser", `dr|${res.duel.id}`);
      await ctx.editMessageText(`⚔️ ${j1.pseudo} défie ${j2.pseudo} !\n💰 10 pts\n\n${j2.pseudo}, tu acceptes ?`, { reply_markup: kb });
      return;
    }

    // Autres modes → afficher le choix de niveau
    await ctx.answerCallbackQuery();
    const nomMode = NOMS_MODES[mode] || mode;
    const kb = new InlineKeyboard()
      .text("🟢 Facile", `level|${mode}|1`).text("🟡 Moyen", `level|${mode}|2`).row()
      .text("🔴 Difficile", `level|${mode}|3`).text("👑 Boss", `level|${mode}|boss`);
    await ctx.editMessageText(`${nomMode} — Choisis le niveau :`, { reply_markup: kb });
    return;
  }

  // ========== ÉTAPE 2 : Choix du niveau → ouvre le lobby ==========
  if (d.startsWith("level|")) {
    const [_, mode, niveau] = d.split("|");
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title);
    const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!g || !j) return;

    if (engine.aPartieActive(ctx.chat.id)) { await ctx.answerCallbackQuery({ text: "Partie en cours !" }); return; }
    await ctx.answerCallbackQuery({ text: "Lobby ouvert !" });

    const nomMode = NOMS_MODES[mode] || mode;
    const nomNiveau = NOMS_NIVEAUX[niveau] || NOMS_NIVEAUX[parseInt(niveau)] || niveau;

    // Créer le lobby
    engine.creerLobby(ctx.chat.id, g, mode, niveau, j,
      // Lobby fermé → lancer la partie selon le mode
      async (participants) => {
        const noms = participants.map((p) => p.pseudo).join(", ");
        const participantsMap = new Map(participants.map((p) => [p.joueur.id_telegram, p]));

        await bot.api.sendMessage(ctx.chat.id, `🚀 C'est parti ! ${participants.length} joueur(s) : ${noms}`);

        if (mode === "qcm") {
          await engine.lancerPartieQCM(ctx.chat.id, g, participantsMap, niveau,
            (q, num, total) => {
              const kb = new InlineKeyboard();
              q.options.forEach((o, i) => { kb.text(o, `qr|${i}`); if (i % 2 === 1) kb.row(); });
              bot.api.sendMessage(ctx.chat.id, `⭐${q.difficulte || 1} Question ${num}/${total}\n❓ ${q.contenu}`, { reply_markup: kb });
            },
            (q) => {
              let msg = `✅ Réponse : ${q.reponse_correcte}`;
              msg += formatTexteApresReponse(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            (classement) => envoyerClassementFin(ctx.chat.id, classement)
          );
        }

        if (mode === "devinette") {
          await engine.lancerPartieDevinette(ctx.chat.id, g, participantsMap, niveau,
            (texte) => { bot.api.sendMessage(ctx.chat.id, texte).catch(() => {}); },
            (q, gagnant) => {
              let msg = `⏰ Personne n'a trouvé ! C'était : ${q.reponse_correcte}`;
              msg += formatTexteApresReponse(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            (classement) => envoyerClassementFin(ctx.chat.id, classement)
          );
        }

        if (mode === "memorisation") {
          await engine.lancerPartieMemo(ctx.chat.id, g, participantsMap, niveau,
            (q, versetATrous, num, total, nbMots) => {
              bot.api.sendMessage(ctx.chat.id,
                `🧠 Verset ${num}/${total} (${nbMots} mot${nbMots > 1 ? "s" : ""} à trouver)\n📖 ${q.reference_biblique || ""}\n\n${versetATrous}\n\n💬 Tapez les mots manquants !`
              );
            },
            (q, gagnant) => {
              let msg = `⏰ Réponse : ${q.reponse_correcte.split(",").join(", ")}`;
              msg += formatTexteApresReponse(q);
              bot.api.sendMessage(ctx.chat.id, msg);
            },
            (classement) => envoyerClassementFin(ctx.chat.id, classement)
          );
        }
      },
      () => { bot.api.sendMessage(ctx.chat.id, "😕 Personne ne s'est inscrit."); }
    );

    const kb = new InlineKeyboard().text("✋ Participer", "lobby|join");
    await ctx.editMessageText(
      `${nomMode} ${nomNiveau}\n\n✋ Participants (1) : ${j.pseudo}\n\n⏱️ 15 secondes pour rejoindre...`,
      { reply_markup: kb }
    );
    return;
  }

  // ========== LOBBY : rejoindre ==========
  if (d === "lobby|join") {
    const j = await db.trouverOuCreerJoueur(ctx.from.id, ctx.from.first_name || "Joueur");
    if (!j) return;
    const res = engine.rejoindrePartie(ctx.chat.id, ctx.from.id, j);
    if (!res.inscrit) { await ctx.answerCallbackQuery({ text: res.raison }); return; }
    await ctx.answerCallbackQuery({ text: `✅ Inscrit (${res.total})` });

    const p = engine.getPartieActive(ctx.chat.id);
    if (p && p.phase === "lobby") {
      const noms = Array.from(p.participants.values()).map((x) => x.pseudo).join(", ");
      const nomMode = NOMS_MODES[p.typeJeu] || p.typeJeu;
      const nomNiv = NOMS_NIVEAUX[p.niveau] || NOMS_NIVEAUX[parseInt(p.niveau)] || "";
      const kb = new InlineKeyboard().text("✋ Participer", "lobby|join");
      try { await ctx.editMessageText(`${nomMode} ${nomNiv}\n\n✋ Participants (${p.participants.size}) : ${noms}\n\n⏱️ Inscriptions en cours...`, { reply_markup: kb }); } catch (e) {}
    }
    return;
  }

  // ========== QCM : réponse ==========
  if (d.startsWith("qr|")) {
    const idx = d.split("|")[1];
    const res = engine.traiterReponseQCM(ctx.chat.id, ctx.from.id, idx);
    if (!res) { await ctx.answerCallbackQuery({ text: "Pas de partie." }); return; }
    if (res.pasInscrit) { await ctx.answerCallbackQuery({ text: "Tu n'es pas inscrit !" }); return; }
    if (res.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Déjà répondu !" }); return; }

    const ts = (res.tempsMs / 1000).toFixed(1);
    await ctx.answerCallbackQuery({ text: res.estCorrecte ? `✅ +${res.points} (${ts}s)` : `❌ ${res.bonneReponse}` });

    if (res.tousRepondu) engine.avancerSiTousRepondu(ctx.chat.id);
    return;
  }

  // ========== DUEL : accepter ==========
  if (d.startsWith("da|")) {
    const id = d.split("|")[1];
    const res = await duels.accepterDuel(id);
    if (!res) { await ctx.answerCallbackQuery({ text: "Expiré." }); return; }
    await ctx.answerCallbackQuery({ text: "⚔️ Accepté !" });
    const q = res.premiereQuestion;
    const kb = new InlineKeyboard();
    q.options.forEach((o, i) => { kb.text(o, `dp|${i}`); if (i % 2 === 1) kb.row(); });
    await ctx.editMessageText(`⚔️ ${res.joueur1.pseudo} vs ${res.joueur2.pseudo}\n\nQ1/${res.totalQuestions} : ${q.contenu}`, { reply_markup: kb });
    return;
  }

  // ========== DUEL : refuser ==========
  if (d.startsWith("dr|")) {
    const id = d.split("|")[1];
    const res = await duels.refuserDuel(id);
    if (!res) { await ctx.answerCallbackQuery({ text: "Expiré." }); return; }
    await ctx.answerCallbackQuery({ text: "Refusé." });
    await ctx.editMessageText(`🚫 ${res.joueur2.pseudo} a refusé.`);
    return;
  }

  // ========== DUEL : réponse ==========
  if (d.startsWith("dp|")) {
    const idx = d.split("|")[1];
    const res = duels.traiterReponseDuel(ctx.chat.id, ctx.from.id, idx);
    if (!res) { await ctx.answerCallbackQuery({ text: "Pas de duel." }); return; }
    if (res.pasJoueur) { await ctx.answerCallbackQuery({ text: "Pas ton duel !" }); return; }
    if (res.dejaRepondu) { await ctx.answerCallbackQuery({ text: "Déjà répondu !" }); return; }
    await ctx.answerCallbackQuery({ text: res.estCorrecte ? `✅ +${res.points}` : "❌" });

    if (res.tousRepondu) {
      const suite = duels.questionSuivanteDuel(ctx.chat.id);
      if (suite) {
        const q = suite.question;
        const kb = new InlineKeyboard();
        q.options.forEach((o, i) => { kb.text(o, `dp|${i}`); if (i % 2 === 1) kb.row(); });
        await bot.api.sendMessage(ctx.chat.id, `Q${suite.numero}/${suite.total} : ${q.contenu}`, { reply_markup: kb });
      } else {
        const fin = await duels.terminerDuel(ctx.chat.id);
        if (!fin) return;
        let msg = `⚔️ FIN !\n\n${fin.joueur1.pseudo} : ${fin.joueur1.score.points} pts\n${fin.joueur2.pseudo} : ${fin.joueur2.score.points} pts\n\n`;
        msg += fin.egalite ? "🤝 Égalité !" : `🏆 ${fin.gagnant.pseudo} gagne ${fin.mise} pts !`;
        await bot.api.sendMessage(ctx.chat.id, msg);
      }
    }
    return;
  }
});

// ============================================
// Messages texte — Devinettes + Mémorisation (TOUJOURS DERNIER)
// ============================================

bot.on("message:text", async (ctx) => {
  if (ctx.message.text.startsWith("/")) return;
  if (ctx.chat.type === "private") return;

  const p = engine.getPartieActive(ctx.chat.id);
  if (!p || p.phase !== "en_cours") return;

  const pseudo = ctx.from.first_name || "Joueur";

  // === Devinette ===
  if (p.typeJeu === "qui_suis_je") {
    const res = engine.verifierReponseDevinette(ctx.chat.id, ctx.from.id, ctx.message.text);
    if (!res || !res.correct) return;

    const j = await db.trouverOuCreerJoueur(ctx.from.id, pseudo);
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
    if (j && g) {
      await db.enregistrerReponse(j.id, g.id, res.question.id, res.reponseCorrecte, true, res.tempsMs, res.points);
    }

    let msg = `🎉 ${pseudo} a trouvé : ${res.reponseCorrecte} !\n`;
    msg += `🔎 ${res.indicesUtilises}/${res.totalIndices} indices | ⭐ +${res.points} pts`;
    msg += formatTexteApresReponse(res.question);
    await ctx.reply(msg);
    return;
  }

  // === Mémorisation ===
  if (p.typeJeu === "memorisation") {
    const res = engine.verifierReponseMemo(ctx.chat.id, ctx.from.id, ctx.message.text);
    if (!res || !res.correct) return;

    const j = await db.trouverOuCreerJoueur(ctx.from.id, pseudo);
    const g = await db.trouverOuCreerGroupe(ctx.chat.id, ctx.chat.title || "Groupe");
    if (j && g) {
      await db.enregistrerReponse(j.id, g.id, res.question.id, res.reponseCorrecte, true, res.tempsMs, res.points);
    }

    const ts = (res.tempsMs / 1000).toFixed(1);
    let msg = `🧠 ${pseudo} a complété le verset ! (${ts}s)\n⭐ +${res.points} pts`;
    msg += formatTexteApresReponse(res.question);
    await ctx.reply(msg);
    return;
  }
});

// ============================================
// Afficher le classement de fin de partie
// ============================================
function envoyerClassementFin(chatId, classement) {
  if (!classement) {
    bot.api.sendMessage(chatId, "❌ Pas assez de questions pour ce niveau."); return;
  }
  const med = ["🥇", "🥈", "🥉"];
  let msg = "🏁 PARTIE TERMINÉE !\n\n";
  classement.forEach((e, i) => {
    msg += `${med[i] || `${i + 1}.`} ${e.pseudo} — ${e.points} pts (${e.bonnes}/${e.total})\n`;
  });
  msg += "\n/bible pour rejouer !";
  bot.api.sendMessage(chatId, msg);
}

// ============================================
// Erreurs + nettoyage
// ============================================
bot.catch((err) => { console.error("Erreur :", err.message); });
setInterval(() => { engine.nettoyerSessionsExpirees().catch(console.error); }, 60000);

bot.start();
console.log("🤖 Bot v3 — /bible avec niveaux + texte biblique + mémorisation !");