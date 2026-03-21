# Guide pas à pas — Phase 3 : Moteur de jeu complet

## Ce que tu vas ajouter

À la fin de cette phase, ton bot aura :
- Le mode **"Qui suis-je ?"** avec indices progressifs toutes les 10s
- Un **système de sessions** (empêche 2 jeux simultanés dans un groupe)
- Un **couvre-feu** configurable par les admins
- Le nettoyage automatique des sessions bloquées
- 12 nouvelles devinettes bibliques avec 4 indices chacune

---

## Étape 3.1 — Exécuter la migration SQL (~3 min)

1. Va dans **Supabase → SQL Editor**
2. Clique **New query**
3. Colle le contenu de `migration-phase3.sql`
4. Clique **Run**

Cela ajoute :
- La table `sessions` (suivi des parties en cours)
- Les colonnes `heure_ouverture`, `heure_fermeture`, `fuseau_horaire` sur `groupes`
- 12 questions de type "qui_suis_je" avec 4 indices chacune

**Vérification** : dans Table Editor, la table `questions` devrait avoir ~42 lignes (30 QCM + 12 devinettes).

---

## Étape 3.2 — Mettre à jour les fichiers (~5 min)

Remplace ces fichiers dans ton dossier :
- `bot.js` → nouvelle version avec tous les modes
- `database.js` → mise à jour (support multi-types)

Ajoute ces **nouveaux fichiers** :
- `game-engine.js` → le moteur de jeu (sessions, timers)
- `couvre-feu.js` → vérification des plages horaires

Pas besoin de `npm install` cette fois — aucune nouvelle dépendance.

---

## Étape 3.3 — Lancer et tester (~15 min)

```bash
npm run dev
```

Tu dois voir :
```
🤖 Bot Phase 3 démarré — QCM + Devinettes + Couvre-feu !
```

### Tests à faire :

**Test 1 — QCM (toujours fonctionnel) :**
Tape `/play` → la question apparaît avec les boutons, comme avant.

**Test 2 — Session unique :**
Pendant un QCM actif, tape `/play` à nouveau → le bot dit "Un jeu est déjà en cours !".

**Test 3 — Qui suis-je ? :**
Tape `/devinette` → le premier indice apparaît. Attends 10s → le deuxième arrive. Tape le nom du personnage (ex: "Jonas") → le bot confirme et donne les points.

**Test 4 — Points dégressifs (devinette) :**
Lance une devinette et réponds dès le 1er indice → 60 pts. Refais-en une et attends le 3e indice → 25 pts.

**Test 5 — Timeout :**
Lance une devinette et ne réponds pas → après ~60s, le bot révèle la réponse.

**Test 6 — Couvre-feu :**
Tape `/config` → voir la config actuelle.
Tape `/config 00:00 00:01` (horaires impossibles) → essaie `/play` → le bot refuse.
Remets les bonnes heures : `/config 06:00 23:00`.

**Test 7 — Config fuseau :**
Tape `/config fuseau Africa/Lagos` → change le fuseau horaire.

---

## Comment ça marche

### Structure des fichiers (Phase 3)

```
bible-game-bot/
├── bot.js           ← Commandes Telegram + routing
├── database.js      ← Fonctions Supabase
├── game-engine.js   ← Sessions + timers + modes de jeu (NOUVEAU)
├── couvre-feu.js     ← Vérification plages horaires (NOUVEAU)
├── package.json
├── .env
└── node_modules/
```

### Flux "Qui suis-je ?"

```
/devinette
  → bot.js vérifie : groupe OK ? Couvre-feu OK ? Pas de jeu en cours ?
  → game-engine.js crée une session + lance les timers
  → Indice 1 envoyé immédiatement
  → setInterval(10s) : envoie indice 2, puis 3, puis 4
  → Un joueur tape "Jonas" dans le chat
  → bot.js intercepte le message texte
  → game-engine.js compare avec la réponse attendue
  → Si correct : calcul des points + nettoyage des timers
  → Si timeout (90s) : révélation de la réponse
```

### Points "Qui suis-je ?"

Le nombre d'indices utilisés détermine les points de base :

| Indices utilisés | Points de base | × difficulté 2 | × difficulté 3 |
|------------------|---------------|-----------------|-----------------|
| 1 seul | 60 pts | 120 pts | 180 pts |
| 2 | 40 pts | 80 pts | 120 pts |
| 3 | 25 pts | 50 pts | 75 pts |
| 4+ | 15 pts | 30 pts | 45 pts |

### Couvre-feu

Le couvre-feu fonctionne par groupe, avec un fuseau horaire configurable. Par défaut : 06h–22h (Africa/Douala). Les admins du groupe peuvent le changer avec `/config HH:MM HH:MM`.

Le bot vérifie l'heure **avant chaque commande de jeu** (`/play`, `/devinette`). Les commandes `/score` et `/classement` fonctionnent toujours, même pendant le couvre-feu.

---

## En cas de problème

**Le bot dit "Un jeu est déjà en cours" mais il n'y en a pas**
→ Une session est restée bloquée. Attends 60 secondes — le nettoyage automatique la supprimera. Si ça persiste, redémarre le bot.

**Les indices n'arrivent pas toutes les 10 secondes**
→ Vérifie que le bot a les droits d'envoyer des messages dans le groupe. Sur Telegram, un bot doit avoir le droit "Post Messages" s'il est dans un canal.

**Le bot ne détecte pas les réponses tapées**
→ Vérifie que le Group Privacy est désactivé (Phase 1, étape 1.2). Sans ça, le bot ne voit pas les messages normaux, seulement les commandes.

**"/config" dit "Seuls les admins peuvent modifier"**
→ Tu dois être admin ou créateur du groupe Telegram pour utiliser /config.

**Le couvre-feu bloque alors qu'on est dans les heures**
→ Vérifie le fuseau horaire avec `/config`. Si ton fuseau n'est pas Africa/Douala, change-le : `/config fuseau Europe/Paris` ou `/config fuseau Africa/Lagos`.

---

## Checklist de fin de Phase 3

- [ ] `/play` lance un QCM avec gestion de session
- [ ] Impossible de lancer 2 jeux simultanément
- [ ] `/devinette` lance un "Qui suis-je ?" avec indices progressifs
- [ ] Les indices arrivent toutes les ~10 secondes
- [ ] Taper le bon nom dans le chat = victoire + points
- [ ] Les points dépendent du nombre d'indices utilisés
- [ ] Le timeout révèle la réponse après 60-90s
- [ ] `/config` affiche et modifie les horaires de couvre-feu
- [ ] Le couvre-feu bloque `/play` et `/devinette` hors horaires
- [ ] `/score` et `/classement` fonctionnent toujours

Phase 4 : les duels entre joueurs et la gamification complète (streaks, titres dynamiques) !
