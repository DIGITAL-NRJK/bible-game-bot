# Guide pas à pas — Phase 4 : Duels et gamification

## Ce que tu vas ajouter

À la fin de cette phase, ton bot aura :
- Commande **/duel random** pour défier un joueur au hasard
- Commande **/duel @mention** pour défier quelqu'un
- Système d'acceptation/refus avec boutons
- 3 questions rapides en duel, comparaison des scores
- Transfert de points misés (10 pts) au gagnant
- Suivi des **streaks** (séries de victoires)
- Commande **/profil** avec stats complètes de duel
- Suivi des jours consécutifs de jeu

---

## Étape 4.1 — Exécuter la migration SQL (~2 min)

1. Va dans **Supabase → SQL Editor**
2. Colle le contenu de `migration-phase4.sql`
3. Clique **Run**

Cela crée 2 nouvelles tables :
- `duels` — historique de chaque affrontement
- `progressions` — streaks, stats de duel par joueur/groupe

**Vérification** : dans Table Editor, tu dois voir les tables `duels` et `progressions`.

---

## Étape 4.2 — Mettre à jour les fichiers (~3 min)

Remplace dans ton dossier :
- `bot.js` → nouvelle version avec commandes de duel

Ajoute ce nouveau fichier :
- `duel-manager.js` → matchmaking, logique de duel, streaks

Les fichiers `database.js`, `game-engine.js`, `couvre-feu.js` restent identiques.

Pas besoin de `npm install` — aucune nouvelle dépendance.

---

## Étape 4.3 — Lancer et tester (~15 min)

```bash
npm run dev
```

### Tests à faire (tu as besoin d'au moins 2 personnes) :

**Test 1 — Prérequis :**
Assure-toi que 2 joueurs ont déjà joué (`/play`) dans le groupe pour avoir des points. Chacun doit avoir au moins 10 points.

**Test 2 — Lancer un duel :**
Tape `/duel random` → le bot choisit un adversaire et affiche les boutons Accepter/Refuser.

**Test 3 — Accepter le duel :**
L'adversaire clique "Accepter" → la première question apparaît. Les deux joueurs répondent. Après que les deux ont répondu, la question suivante arrive.

**Test 4 — Fin du duel :**
Après 3 questions, le bot affiche le score final et transfère les points.

**Test 5 — Refuser un duel :**
Lance un autre duel, l'adversaire clique "Refuser" → le duel est annulé.

**Test 6 — Profil :**
Tape `/profil` → affiche les stats de duel (victoires, défaites, streak).

**Test 7 — Pas assez de points :**
Si un joueur a 0 points, `/duel random` doit dire qu'il n'a pas assez de points.

---

## Comment fonctionnent les duels

### Flux complet

```
1. Joueur A tape /duel random
2. Bot cherche un adversaire parmi les 10 joueurs les plus récents
3. Bot affiche : "A défie B ! 10 pts misés" + boutons Accepter/Refuser
4. B clique Accepter → 3 questions QCM arrivent une par une
5. Les deux joueurs répondent via boutons (15s max par question)
6. Après 3 questions, le bot compare les scores
7. Le gagnant reçoit +10 pts, le perdant perd -10 pts
8. La streak du gagnant augmente, celle du perdant est remise à 0
```

### Points de mise

Par défaut, la mise est de 10 points. Les deux joueurs doivent avoir au moins 10 points pour participer. Le perdant ne peut pas descendre en dessous de 0.

### Streaks

Chaque victoire consécutive augmente ta streak de 1. Une défaite la remet à 0. Ta meilleure streak est enregistrée à vie. Visible dans `/profil`.

### Protection

- Un joueur ne peut pas se défier lui-même
- Un duel expire après 60 secondes si non accepté
- Seuls les deux joueurs du duel peuvent répondre aux questions
- Chaque joueur ne peut répondre qu'une fois par question

---

## Structure des fichiers (Phase 4)

```
bible-game-bot/
├── bot.js             ← Commandes + routing (MAJ)
├── database.js        ← Fonctions Supabase (inchangé)
├── game-engine.js     ← Sessions QCM + devinettes (inchangé)
├── duel-manager.js    ← Matchmaking + logique duel (NOUVEAU)
├── couvre-feu.js       ← Plages horaires (inchangé)
├── package.json
├── .env
└── node_modules/
```

---

## En cas de problème

**"Aucun adversaire disponible"**
→ Il faut qu'au moins 2 personnes aient joué `/play` dans le groupe pour être dans la table `scores`.

**Le duel se lance mais les questions n'apparaissent pas**
→ Vérifie qu'il y a au moins 3 questions QCM dans ta table `questions`.

**"Tu n'as pas assez de points"**
→ Joue quelques `/play` pour accumuler des points avant de lancer un duel.

**Le duel reste bloqué après une question**
→ Les deux joueurs doivent répondre pour passer à la question suivante. Si un joueur ne répond pas, le duel reste en attente. (On pourrait ajouter un timeout par question dans une version future.)

**Les boutons Accepter/Refuser ne fonctionnent pas**
→ Vérifie que le bot n'a pas été redémarré entre le moment où le défi a été lancé et le clic — les duels en attente sont en mémoire.

---

## Checklist de fin de Phase 4

- [ ] `/duel random` trouve un adversaire et affiche le défi
- [ ] L'adversaire peut accepter ou refuser avec les boutons
- [ ] 3 questions QCM apparaissent pendant le duel
- [ ] Les deux joueurs répondent via boutons
- [ ] Le score final est affiché avec le gagnant
- [ ] Le gagnant gagne +10 pts, le perdant perd -10 pts
- [ ] `/profil` affiche les stats de duel et la streak
- [ ] Le couvre-feu s'applique aussi aux duels
- [ ] Un joueur sans assez de points ne peut pas duel

Phase 5 (dernière avant le déploiement) : mise en production sur Fly.io !
