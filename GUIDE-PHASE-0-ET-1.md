# Guide pas à pas — Phase 0 et Phase 1

## Ce que tu vas accomplir aujourd'hui

À la fin de ce guide, tu auras un bot Telegram qui :
- Répond à `/start` dans un groupe
- Envoie un QCM biblique avec des boutons cliquables
- Dit si la réponse est bonne ou mauvaise

Tout ça en UN SEUL fichier de ~60 lignes.

---

## PHASE 0 — Installer ton environnement (~30 min)

### Étape 0.1 — Installer Node.js

Node.js est le moteur qui fait tourner ton code JavaScript.

1. Va sur **https://nodejs.org**
2. Clique sur le bouton vert **"LTS"** (Long Term Support) — c'est la version stable
3. Télécharge et installe (laisse toutes les options par défaut)

**Vérification** : Ouvre un terminal et tape :
```bash
node --version
```
Tu dois voir quelque chose comme `v22.x.x`. Si tu vois ça, c'est bon.

> **Comment ouvrir un terminal ?**
> - **Windows** : Cherche "PowerShell" ou "Invite de commandes" dans le menu Démarrer
> - **Mac** : Cherche "Terminal" dans Spotlight (Cmd + Espace)
> - **Linux** : Ctrl + Alt + T

### Étape 0.2 — Installer VS Code (éditeur de code)

1. Va sur **https://code.visualstudio.com**
2. Télécharge et installe
3. Ouvre VS Code

> **Pourquoi VS Code ?** C'est gratuit, léger, et il t'aide en surlignant les erreurs dans ton code. Tu peux aussi ouvrir le terminal directement dedans (menu Terminal → Nouveau Terminal).

### Étape 0.3 — Créer le dossier du projet

Dans ton terminal :
```bash
mkdir bible-game-bot
cd bible-game-bot
```

Puis ouvre ce dossier dans VS Code :
```bash
code .
```

> `mkdir` = créer un dossier. `cd` = entrer dedans. `code .` = ouvrir VS Code ici.

### Étape 0.4 — Initialiser le projet Node.js

Toujours dans le terminal (tu peux utiliser celui de VS Code) :
```bash
npm init -y
```

Cela crée un fichier `package.json` — c'est la "carte d'identité" de ton projet.

### Étape 0.5 — Installer la bibliothèque Telegram

```bash
npm install grammy
```

`grammy` est la bibliothèque qui permet à ton code de parler avec Telegram. C'est la meilleure pour les débutants.

**Vérification** : Tu dois maintenant avoir ces fichiers dans ton dossier :
```
bible-game-bot/
├── node_modules/    ← (plein de fichiers, ne touche pas)
├── package.json
└── package-lock.json
```

---

## PHASE 1 — Bot Telegram minimum viable (~1h)

### Étape 1.1 — Créer le bot sur Telegram

1. Ouvre Telegram (téléphone ou ordinateur)
2. Cherche **@BotFather** (c'est le bot officiel qui crée les bots)
3. Envoie-lui la commande : `/newbot`
4. Il te demande un **nom** → tape par exemple : `Bible Quiz Bot`
5. Il te demande un **username** → tape quelque chose d'unique, par exemple : `mon_bible_quiz_bot` (doit finir par "bot")
6. BotFather te donne un **token** qui ressemble à ceci :
   ```
   123456789:ABCdefGHIjklMNOpqrsTUVwxyz
   ```
7. **COPIE CE TOKEN** et garde-le précieusement. Ne le partage jamais publiquement.

### Étape 1.2 — Autoriser le bot dans les groupes

Toujours avec @BotFather :
1. Envoie `/mybots`
2. Sélectionne ton bot
3. Va dans **Bot Settings → Group Privacy → Turn off**

> Ceci permet au bot de lire les messages dans un groupe (par défaut, il ne voit que les commandes).

### Étape 1.3 — Créer le fichier principal

Dans VS Code, crée un nouveau fichier appelé `bot.js` et colle ce code :

```javascript
// ============================================
// BIBLE GAME BOT — Version minimum viable
// ============================================

const { Bot, InlineKeyboard } = require("grammy");

// Remplace par TON token (celui donné par BotFather)
const bot = new Bot("METS_TON_TOKEN_ICI");

// -------------------------------------------
// Quelques questions en dur (pour tester)
// -------------------------------------------
const questions = [
  {
    texte: "Qui a été avalé par un grand poisson ?",
    options: ["Moïse", "Jonas", "David", "Élie"],
    bonne_reponse: 1,  // Index 0 = Moïse, 1 = Jonas, etc.
    reference: "Jonas 2:1",
  },
  {
    texte: "Combien de jours Jésus a-t-il passé dans le désert ?",
    options: ["7", "12", "30", "40"],
    bonne_reponse: 3,
    reference: "Matthieu 4:2",
  },
  {
    texte: "Qui a construit l'arche ?",
    options: ["Abraham", "Noé", "Salomon", "Adam"],
    bonne_reponse: 1,
    reference: "Genèse 6:14",
  },
  {
    texte: "Quel est le premier livre de la Bible ?",
    options: ["Exode", "Psaumes", "Genèse", "Matthieu"],
    bonne_reponse: 2,
    reference: "Genèse 1:1",
  },
  {
    texte: "Qui a tué Goliath ?",
    options: ["Saül", "David", "Samson", "Josué"],
    bonne_reponse: 1,
    reference: "1 Samuel 17:50",
  },
];

// -------------------------------------------
// Commande /start — Message de bienvenue
// -------------------------------------------
bot.command("start", async (ctx) => {
  await ctx.reply(
    "👋 Bienvenue dans le Bible Quiz Bot !\n\n" +
    "Commandes disponibles :\n" +
    "  /play — Lancer une question\n" +
    "  /help — Aide\n\n" +
    "Tape /play pour commencer !"
  );
});

// -------------------------------------------
// Commande /help
// -------------------------------------------
bot.command("help", async (ctx) => {
  await ctx.reply(
    "📖 Bible Quiz Bot — Aide\n\n" +
    "Ce bot pose des questions bibliques.\n" +
    "Tape /play pour recevoir une question.\n" +
    "Clique sur un bouton pour répondre.\n" +
    "Plus tu réponds vite, plus tu gagnes de points !"
  );
});

// -------------------------------------------
// Commande /play — Poser une question
// -------------------------------------------
bot.command("play", async (ctx) => {
  // Choisir une question au hasard
  const question = questions[Math.floor(Math.random() * questions.length)];

  // Créer les boutons
  const clavier = new InlineKeyboard();
  question.options.forEach((option, index) => {
    // Le callback_data encode : index_de_la_bonne_reponse|index_cliqué|reference
    clavier.text(option, `reponse|${question.bonne_reponse}|${index}|${question.reference}`);
    if (index % 2 === 1) clavier.row(); // 2 boutons par ligne
  });

  await ctx.reply(`❓ ${question.texte}`, {
    reply_markup: clavier,
  });
});

// -------------------------------------------
// Quand un joueur clique sur un bouton
// -------------------------------------------
bot.on("callback_query:data", async (ctx) => {
  const data = ctx.callbackQuery.data;
  const [_, bonneReponse, choix, reference] = data.split("|");

  const pseudo = ctx.from.first_name || "Joueur";
  const estCorrect = bonneReponse === choix;

  if (estCorrect) {
    await ctx.answerCallbackQuery({ text: "✅ Bonne réponse !" });
    await ctx.reply(
      `✅ Bravo ${pseudo} ! Bonne réponse !\n📖 Référence : ${reference}`
    );
  } else {
    await ctx.answerCallbackQuery({ text: "❌ Mauvaise réponse !" });
    await ctx.reply(
      `❌ Dommage ${pseudo} ! Ce n'était pas ça.\n📖 Référence : ${reference}`
    );
  }
});

// -------------------------------------------
// Lancer le bot
// -------------------------------------------
bot.start();
console.log("🤖 Bot démarré ! Envoie /play dans Telegram.");
```

### Étape 1.4 — Mettre ton token

Dans le code, remplace `"METS_TON_TOKEN_ICI"` par le token donné par BotFather :
```javascript
const bot = new Bot("123456789:ABCdefGHIjklMNOpqrsTUVwxyz");
```

### Étape 1.5 — Lancer le bot

Dans le terminal :
```bash
node bot.js
```

Tu dois voir :
```
🤖 Bot démarré ! Envoie /play dans Telegram.
```

**Le bot tourne maintenant sur ton ordinateur.** Tant que le terminal est ouvert, le bot fonctionne.

### Étape 1.6 — Tester dans Telegram

1. Crée un groupe Telegram de test (ou utilise un groupe existant)
2. Ajoute ton bot au groupe (cherche-le par son @username)
3. Tape `/start` dans le groupe → Le bot doit répondre
4. Tape `/play` → Une question avec des boutons apparaît
5. Clique sur un bouton → Le bot dit si c'est correct

### Étape 1.7 — Ajouter le rechargement automatique (confort)

Pour ne pas relancer `node bot.js` à chaque modification :

```bash
npm install --save-dev nodemon
```

Puis dans `package.json`, ajoute dans la section `"scripts"` :
```json
"scripts": {
  "dev": "nodemon bot.js"
}
```

Maintenant lance avec :
```bash
npm run dev
```

Le bot redémarre automatiquement quand tu modifies `bot.js`.

---

## Checklist de fin de Phase 1

Avant de passer à la Phase 2, vérifie que tout fonctionne :

- [ ] `node --version` affiche une version
- [ ] Le bot répond à `/start` dans un groupe Telegram
- [ ] Le bot envoie une question avec des boutons quand tu tapes `/play`
- [ ] Cliquer sur un bouton affiche "Bonne réponse" ou "Mauvaise réponse"
- [ ] La référence biblique s'affiche après chaque réponse

Si tout est coché, tu es prêt pour la Phase 2 : connecter la base de données pour sauvegarder les scores !

---

## En cas de problème

**"Error: 401 Unauthorized"**
→ Ton token est incorrect. Vérifie que tu as bien copié le token de BotFather.

**"Error: 409 Conflict"**
→ Deux instances du bot tournent en même temps. Ferme tous les terminaux et relance.

**Le bot ne répond pas dans le groupe**
→ Vérifie que tu as désactivé le Group Privacy (étape 1.2).

**"Cannot find module 'grammy'"**
→ Tu n'as pas installé grammy. Tape `npm install grammy` dans le bon dossier.

**Le terminal affiche des erreurs rouges incompréhensibles**
→ Copie-colle le message d'erreur tel quel dans notre prochaine conversation, je t'aiderai à le résoudre.
