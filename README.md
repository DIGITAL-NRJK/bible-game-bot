# 📖 Bible Game Bot

Bot Telegram éducatif pour groupes de jeunes adolescents. Apprendre des histoires, personnages et versets bibliques de manière ludique, directement dans les discussions de groupe.

---

## 🎮 Fonctionnalités

### Modes de jeu

**📝 QCM Rapide**
5 questions à choix multiples enchaînées. Les joueurs cliquent sur les boutons pour répondre. Points dégressifs selon la vitesse : plus tu es rapide, plus tu gagnes.

**🔎 Devinette (Qui suis-je ?)**
Des indices sur un personnage biblique arrivent toutes les 10 secondes. Les joueurs tapent le nom dans le chat. Moins d'indices utilisés = plus de points.

**🧠 Mémorisation (Verset à trous)**
Un verset célèbre s'affiche avec des mots manquants (\_\_\_\_\_). Les joueurs tapent les mots manquants. Le premier à trouver tous les mots gagne.

**⚔️ Duel**
Affrontement 1v1 en 3 questions rapides. Le gagnant remporte les points misés par le perdant. Matchmaking aléatoire ou défi ciblé.

### Niveaux de difficulté

| Niveau | Difficulté | Timer par question |
|--------|-----------|-------------------|
| 🟢 Facile | Questions de base | 12 secondes |
| 🟡 Intermédiaire | Questions modérées | 12 secondes |
| 🔴 Difficile | Questions avancées | 10 secondes |
| 👑 Boss | Questions de niveau 3+ | 8 secondes |

### Système de jeu

- **Lobby** : 15 secondes d'inscription avant chaque partie avec compte à rebours visible
- **Barre de progression** : `██████░░░░ 3/5` affichée à chaque question
- **Joueur le plus rapide** : annoncé entre chaque question
- **Feedback temps réel** : "3/5 ont répondu" affiché dans les popups
- **Texte biblique** : passage Louis Segond 1910 + lien BibleGateway (Segond 21) après chaque réponse
- **Bouton Rejouer** : relancer le même mode et niveau en un clic
- **Résumé en DM** : chaque participant reçoit ses stats en message privé après la partie

### Gamification

- **Points dégressifs** : < 3s = 100%, < 5s = 80%, < 10s = 60%, < 15s = 40%, > 15s = 20%
- **Titres honorifiques** : Novice → Disciple → Lévite → Sacrificateur → Prophète → Apôtre → Patriarche
- **Streaks** : séries de victoires consécutives en duel
- **Jours consécutifs** : suivi de l'assiduité quotidienne
- **Classement** : top 10 par groupe

### Administration

- **Couvre-feu** : plages horaires configurables par groupe (`/config 18:00 21:00`)
- **Fuseau horaire** : configurable (`/config fuseau Africa/Douala`)
- **Anti-spam** : `/bible` limité à 1 fois par minute par groupe

---

## 📋 Commandes

| Commande | Description |
|----------|-------------|
| `/bible` | Menu principal — choisir un mode et un niveau |
| `/duel random` | Défier un joueur au hasard |
| `/duel @mention` | Défier un joueur spécifique |
| `/profil` | Score, titre, stats de duel, streak |
| `/score` | Score rapide |
| `/classement` | Top 10 du groupe |
| `/config` | Voir/modifier le couvre-feu (admins) |
| `/help` | Aide complète |

---

## 🛠️ Stack technique

| Couche | Technologie |
|--------|-------------|
| Runtime | Node.js 20+ |
| Framework bot | [grammy](https://grammy.dev/) |
| Base de données | [Supabase](https://supabase.com/) (PostgreSQL) |
| Hébergement | Local / [Railway](https://railway.com/) (5$/mois) |

---

## 📁 Structure du projet

```
bible-game-bot/
├── bot.js              ← Point d'entrée — commandes, menus, callbacks
├── game-engine.js      ← Moteur de jeu — lobby, sessions, timers, modes
├── duel-manager.js     ← Duels — matchmaking, scoring, streaks
├── database.js         ← Fonctions Supabase — joueurs, scores, questions
├── couvre-feu.js       ← Vérification des plages horaires
├── package.json        ← Dépendances et scripts
├── .env                ← Variables secrètes (non versionné)
├── .env.example        ← Modèle du .env
├── Dockerfile          ← Build pour le déploiement
├── fly.toml            ← Config Fly.io (optionnel)
├── .dockerignore       ← Fichiers exclus du build
└── .gitignore          ← Fichiers exclus de Git
```

---

## 🗄️ Base de données

### Tables

| Table | Description |
|-------|-------------|
| `joueurs` | Profils (ID Telegram, pseudo, date d'inscription) |
| `groupes` | Groupes Telegram (horaires, fuseau, session en cours) |
| `questions` | Bibliothèque de contenu (QCM, devinettes, mémorisation) |
| `scores` | Points par joueur par groupe |
| `reponses` | Historique de chaque réponse individuelle |
| `sessions` | Suivi des parties (type, statut, timestamps) |
| `duels` | Historique des affrontements 1v1 |
| `progressions` | Streaks, jours consécutifs, stats de duel |

### Schéma des questions

```
questions
├── id                  UUID (PK)
├── type_jeu            "qcm" | "qui_suis_je" | "memorisation"
├── contenu             Texte de la question / verset complet
├── options             JSON — choix QCM / indices devinette / verset à trous
├── reponse_correcte    Réponse attendue (ou mots séparés par virgules)
├── reference_biblique  Ex: "Jean 3:16"
├── difficulte          1 (facile) à 3 (difficile)
├── categorie           "Ancien Testament" / "Nouveau Testament" / "Général"
├── texte_contexte      Passage LSG 1910 (domaine public)
└── lien_bible          URL BibleGateway vers la version S21
```

### Contenu actuel

| Type | Quantité | Niveaux couverts |
|------|----------|-----------------|
| QCM | ~75 | 1, 2, 3 |
| Devinettes | ~27 | 1, 2, 3 |
| Mémorisation | ~26 | 1, 2, 3 |
| **Total** | **~128** | |

---

## 🚀 Installation

### Prérequis

- [Node.js](https://nodejs.org/) 20 ou supérieur
- Un compte [Supabase](https://supabase.com/) (gratuit)
- Un bot Telegram créé via [@BotFather](https://t.me/BotFather)

### 1. Cloner le projet

```bash
git clone https://github.com/ton-utilisateur/bible-game-bot.git
cd bible-game-bot
```

### 2. Installer les dépendances

```bash
npm install
```

### 3. Créer la base de données

Connecte-toi à [Supabase](https://supabase.com/), crée un projet, puis exécute les fichiers SQL suivants dans l'ordre via le SQL Editor :

1. `schema-phase2.sql` — tables de base + 30 questions QCM
2. `migration-phase3.sql` — table sessions + 12 devinettes
3. `migration-phase4.sql` — tables duels + progressions
4. `migration-1-structure.sql` — colonnes texte_contexte et lien_bible
5. `migration-2-donnees.sql` — textes bibliques pour les QCM existants + 12 mémorisations
6. `pack-contenu.sql` — 74 questions supplémentaires

### 4. Configurer les variables d'environnement

Copie `.env.example` en `.env` et remplis les valeurs :

```
BOT_TOKEN=ton_token_botfather
SUPABASE_URL=https://xxxxx.supabase.co
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIs...
```

### 5. Configurer le bot Telegram

1. Parle à [@BotFather](https://t.me/BotFather) sur Telegram
2. `/mybots` → sélectionne ton bot → **Bot Settings** → **Group Privacy** → **Turn off**
3. Ajoute le bot à un groupe Telegram de test

### 6. Lancer le bot

```bash
npm run dev
```

Tape `/bible` dans le groupe — le menu de jeu apparaît.

---

## ☁️ Déploiement (optionnel)

### Railway (recommandé — 5$/mois)

1. Crée un compte sur [railway.com](https://railway.com/)
2. Connecte ton repo GitHub
3. Ajoute les variables d'environnement (`BOT_TOKEN`, `SUPABASE_URL`, `SUPABASE_KEY`)
4. Railway détecte le `Dockerfile` et déploie automatiquement

### Fly.io (alternative — ~3-5$/mois)

```bash
fly launch --no-deploy
fly secrets set BOT_TOKEN="..." SUPABASE_URL="..." SUPABASE_KEY="..."
fly deploy
```

> ⚠️ Fly.io n'a plus de plan gratuit pour les nouveaux utilisateurs (trial de 2h seulement).

### Exécution locale

Le bot peut tourner directement sur ton ordinateur avec `npm run dev`. Il fonctionne tant que le terminal est ouvert. Suffisant pour tester avec un groupe.

---

## 📖 Ajouter des questions

### Via Supabase (interface web)

1. Va dans **Supabase** → **Table Editor** → table `questions`
2. Clique **Insert Row**
3. Remplis les champs selon le type :

#### QCM

| Champ | Exemple |
|-------|---------|
| `type_jeu` | `qcm` |
| `contenu` | `Qui a construit l'arche ?` |
| `options` | `["Abraham", "Noé", "Salomon", "Adam"]` |
| `reponse_correcte` | `Noé` |
| `reference_biblique` | `Genèse 6:14` |
| `difficulte` | `1` |
| `categorie` | `Ancien Testament` |
| `texte_contexte` | `Fais-toi une arche de bois de gopher...` |
| `lien_bible` | `https://www.biblegateway.com/passage/?search=...` |

#### Devinette (Qui suis-je ?)

| Champ | Exemple |
|-------|---------|
| `type_jeu` | `qui_suis_je` |
| `contenu` | `Qui suis-je ?` |
| `options` | `["Indice 1...", "Indice 2...", "Indice 3...", "Indice 4..."]` |
| `reponse_correcte` | `Jonas` |
| `reference_biblique` | `Jonas 1-4` |
| `difficulte` | `2` |

#### Mémorisation (Verset à trous)

| Champ | Exemple |
|-------|---------|
| `type_jeu` | `memorisation` |
| `contenu` | `Car Dieu a tant aimé le monde...` (verset complet) |
| `options` | `["Car Dieu a tant aimé le _____ qu'il a donné..."]` |
| `reponse_correcte` | `monde` (ou `monde,unique` pour plusieurs mots) |
| `reference_biblique` | `Jean 3:16` |
| `difficulte` | `1` (1 mot), `2` (2 mots), `3` (3+ mots) |

### Via SQL

```sql
INSERT INTO questions (type_jeu, contenu, options, reponse_correcte,
  reference_biblique, difficulte, categorie, texte_contexte, lien_bible)
VALUES (
  'qcm',
  'Ta question ici ?',
  '["Option A", "Option B", "Option C", "Option D"]',
  'Option B',
  'Genèse 1:1',
  1,
  'Ancien Testament',
  'Texte LSG 1910 ici...',
  'https://www.biblegateway.com/passage/?search=...'
);
```

---

## ⚙️ Configuration du couvre-feu

Les admins du groupe Telegram peuvent configurer les plages horaires :

```
/config                          → Voir la config actuelle
/config 18:00 21:00              → Jeu autorisé de 18h à 21h
/config fuseau Africa/Douala     → Changer le fuseau horaire
/config fuseau Europe/Paris
/config fuseau Africa/Lagos
```

Le bot refuse les commandes `/bible` et `/duel` en dehors des heures autorisées. Les commandes `/profil`, `/score` et `/classement` fonctionnent toujours.

---

## 🏗️ Architecture

```
Telegram                    Serveur Node.js                Supabase
────────                    ───────────────                ────────

 /bible        ──────►  bot.js (commandes, menus)
                              │
 Boutons       ◄──────  game-engine.js (lobby, timers)  ──► questions
                              │                              scores
 Réponses      ──────►  duel-manager.js (matchmaking)   ──► reponses
                              │                              sessions
 /profil       ──────►  database.js (Supabase client)   ──► joueurs
                              │                              groupes
 /config       ──────►  couvre-feu.js (plages horaires)     duels
                                                             progressions
```

### Flux d'une partie QCM

```
1. Joueur tape /bible → menu mode (4 boutons)
2. Clic "QCM" → menu niveau (4 boutons)
3. Clic "Facile" → lobby 15s avec countdown
4. Joueurs cliquent "Participer"
5. Lobby ferme → 5 questions enchaînées (12s chacune)
6. Si tous ont répondu → question suivante immédiatement
7. Entre chaque question → réponse + texte biblique + joueur le plus rapide
8. Après 5 questions → classement + bouton rejouer + résumé en DM
```

---

## 🔒 Sécurité

- Les tokens et clés API sont dans `.env` (jamais dans le code)
- `.env` est exclu de Git via `.gitignore`
- Le couvre-feu est appliqué côté serveur (impossible à contourner)
- Anti-spam : 1 `/bible` par minute par groupe
- Seuls les admins Telegram peuvent modifier la configuration

---

## 📝 Notes sur le copyright biblique

- Les textes affichés dans le bot sont en **Louis Segond 1910** (domaine public)
- Les liens renvoient vers **BibleGateway** pour la consultation en **Segond 21** (S21) — pas de reproduction du texte S21 dans le bot
- La **Parole Vivante** (Alfred Kuen) est sous copyright et n'est pas utilisée

---

## 🤝 Contribuer

### Ajouter des questions

La contribution la plus utile est d'enrichir la banque de questions. Chaque question doit avoir :
- Un texte clair et sans ambiguïté
- 4 options de réponse (dont une seule correcte)
- Une référence biblique
- Un texte de contexte en Louis Segond 1910
- Un lien BibleGateway

### Signaler un bug

Si le bot a un comportement inattendu, note :
- La commande utilisée
- Le message d'erreur (si visible)
- Le contexte (groupe ou privé, pendant un jeu ou non)

---

## 📄 Licence

Ce projet est un outil éducatif destiné aux groupes de jeunes. Utilisation libre à des fins non commerciales.

---

## 🙏 Remerciements

Conçu pour les groupes de jeunes chrétiens francophones. Les textes bibliques proviennent de la traduction Louis Segond 1910 (domaine public). Les liens de consultation renvoient vers [BibleGateway](https://www.biblegateway.com/) pour la version Segond 21.
