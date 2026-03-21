# Guide pas à pas — Phase 2 : Base de données

## Ce que tu vas accomplir

À la fin de cette phase, ton bot :
- Pioche les questions depuis une vraie base de données (30 questions incluses)
- Enregistre chaque joueur automatiquement
- Sauvegarde les scores entre les parties
- Calcule des points dégressifs selon la vitesse de réponse
- Affiche ton score avec /score et le classement avec /classement
- Attribue des titres honorifiques (Novice → Patriarche)

---

## Étape 2.1 — Créer le projet Supabase (~10 min)

Supabase, c'est une base de données PostgreSQL gratuite avec une interface web simple.

1. Va sur **https://supabase.com**
2. Clique **Start your project** (ou Sign Up)
3. Connecte-toi avec ton compte **GitHub** (si tu n'en as pas, crée-en un sur github.com — c'est gratuit et utile pour tout développeur)
4. Clique **New project**
5. Remplis :
   - **Name** : `bible-game-bot`
   - **Database Password** : choisis un mot de passe fort et note-le
   - **Region** : choisis la plus proche de toi (ex: `West EU (Ireland)` si tu es en Afrique/Europe)
6. Clique **Create new project** et attends ~2 minutes

### Récupérer tes clés API

Une fois le projet créé :

1. Dans le menu à gauche, clique sur **Settings** (l'icône engrenage)
2. Puis **API** dans le sous-menu
3. Tu vas voir deux informations importantes :
   - **Project URL** → copie l'URL (ex: `https://abcdefg.supabase.co`)
   - **anon public key** → copie la clé (une longue chaîne commençant par `eyJ...`)

**Garde ces deux valeurs**, on en a besoin juste après.

---

## Étape 2.2 — Créer les tables et insérer les questions (~5 min)

1. Dans Supabase, clique sur **SQL Editor** dans le menu à gauche
2. Clique **New query**
3. Ouvre le fichier **schema-phase2.sql** que tu as téléchargé
4. Copie TOUT le contenu du fichier
5. Colle-le dans l'éditeur SQL de Supabase
6. Clique le bouton **Run** (ou Ctrl+Enter)

Tu devrais voir un message de succès. Pour vérifier :
1. Clique sur **Table Editor** dans le menu à gauche
2. Tu dois voir les tables : `joueurs`, `groupes`, `questions`, `scores`, `reponses`
3. Clique sur `questions` → tu dois voir 30 questions bibliques

Si tu vois les 30 questions, c'est parfait !

---

## Étape 2.3 — Installer les nouvelles dépendances (~5 min)

Retour dans ton dossier `bible-game-bot`. Remplace les fichiers par ceux téléchargés :
- `bot.js` (nouvelle version avec base de données)
- `database.js` (nouveau fichier — les fonctions de base de données)
- `package.json` (mis à jour avec les nouvelles dépendances)

Puis dans le terminal :
```bash
npm install
```

Cela installe deux nouvelles bibliothèques :
- `@supabase/supabase-js` — pour communiquer avec ta base de données
- `dotenv` — pour lire les variables secrètes depuis un fichier

---

## Étape 2.4 — Configurer les variables d'environnement (~3 min)

Les tokens et clés secrètes ne doivent JAMAIS être écrits directement dans le code. On utilise un fichier `.env`.

1. Copie le fichier `.env.example` et renomme la copie en `.env`
2. Ouvre `.env` dans VS Code
3. Remplis les 3 valeurs :

```
BOT_TOKEN=ton_token_botfather_ici
SUPABASE_URL=https://abcdefg.supabase.co
SUPABASE_KEY=eyJhbGciOiJIUzI1NiIs...
```

**IMPORTANT** : le fichier `.env` ne doit jamais être partagé ni mis sur internet. Si tu utilises Git plus tard, ajoute `.env` dans ton fichier `.gitignore`.

---

## Étape 2.5 — Lancer et tester (~10 min)

```bash
npm run dev
```

Tu dois voir :
```
🤖 Bot démarré avec base de données !
```

### Tests à faire dans ton groupe Telegram :

**Test 1 — Question depuis la BDD :**
Tape `/play`. La question vient maintenant de la base de données (tu verras des étoiles ⭐ indiquant la difficulté).

**Test 2 — Points dégressifs :**
Réponds vite (<3s) et tu verras "100% des points". Réponds lentement et tu auras moins.

**Test 3 — Score persistant :**
Tape `/score`. Tu vois tes points, ton pourcentage de bonnes réponses, et ton titre.

**Test 4 — Classement :**
Demande à un ami de jouer aussi, puis tape `/classement`. Le top 10 s'affiche.

**Test 5 — Persistance :**
Arrête le bot (Ctrl+C dans le terminal), relance-le. Tape `/score` — tes points sont toujours là !

---

## Comment ça marche (pour comprendre)

### Structure des fichiers

```
bible-game-bot/
├── bot.js          ← Le bot Telegram (commandes, boutons)
├── database.js     ← Les fonctions qui parlent à Supabase
├── package.json    ← Les dépendances du projet
├── .env            ← Tes secrets (NE PAS PARTAGER)
├── .env.example    ← Le modèle du .env (partageable)
└── node_modules/   ← Les bibliothèques installées
```

### Flux d'une question

```
/play → database.js récupère une question aléatoire depuis Supabase
     → bot.js crée les boutons et envoie la question
     → Le joueur clique sur un bouton
     → bot.js calcule le temps de réponse
     → database.js vérifie la réponse
     → database.js enregistre la réponse dans l'historique
     → database.js met à jour le score
     → bot.js affiche le résultat avec les points gagnés
```

### Système de points

Les points dépendent de DEUX choses :
- La **difficulté** de la question (1 à 3 étoiles → base de 20 à 60 pts)
- La **vitesse** de ta réponse (multiplicateur de 20% à 100%)

Exemples :
- Question ⭐ (20pts base), réponse en 2s → 20 × 1.0 = 20 pts
- Question ⭐⭐⭐ (60pts base), réponse en 2s → 60 × 1.0 = 60 pts
- Question ⭐⭐⭐ (60pts base), réponse en 12s → 60 × 0.4 = 24 pts

---

## En cas de problème

**"Error: Invalid API key"**
→ Vérifie que ta `SUPABASE_KEY` dans `.env` est correcte (copie-la à nouveau depuis Supabase > Settings > API).

**"Error: relation 'questions' does not exist"**
→ Le SQL n'a pas été exécuté. Retourne dans SQL Editor de Supabase et relance le script.

**"Cannot find module 'dotenv'"**
→ Tape `npm install` dans ton dossier (les nouvelles dépendances n'ont pas été installées).

**"Cannot find module './database.js'"**
→ Vérifie que le fichier `database.js` est bien dans le même dossier que `bot.js`.

**Les questions ne s'affichent pas**
→ Va dans Supabase > Table Editor > questions et vérifie qu'il y a bien des lignes.

**Le bot dit "Aucune question trouvée"**
→ Même vérification. Si la table est vide, relance le script SQL.

---

## Checklist de fin de Phase 2

- [ ] Le projet Supabase est créé
- [ ] Les 5 tables existent (joueurs, groupes, questions, scores, reponses)
- [ ] 30 questions sont dans la table `questions`
- [ ] Le fichier `.env` contient les 3 variables
- [ ] `/play` pose une question depuis la BDD
- [ ] Les points dégressifs fonctionnent (rapide = plus de points)
- [ ] `/score` affiche le score et le titre
- [ ] `/classement` affiche le top 10
- [ ] Après redémarrage du bot, les scores sont conservés

Quand tout est coché, tu es prêt pour la Phase 3 : le moteur de jeu complet (sessions, timers, couvre-feu, mode "Qui suis-je ?") !
