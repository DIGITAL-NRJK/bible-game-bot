# WebApp Quiz biblique

Application privée pour un groupe de jeunes. Connexion sur invitation, quiz solo, défis entre membres et classements.

## Dossiers
- `apps/web` : interface React
- `apps/api` : Cloudflare Worker (API, connexion)
- `packages/game` : règles de jeu
- `db/` : schéma Neon et migrations
- la racine : bot Telegram (encore sur Supabase)

## Plateau « La Traversée »
Une partie = un Durable Object (`apps/api/src/partie-do.ts`), effacé après la partie. Les règles sont dans `packages/game/src/plateau.ts`. Tant qu'un format (« Qui a dit ? », Boss Final) n'a pas de questions, un QCM le remplace.

## Invitations
Dans `/admin`, un lien par groupe, sans date de fin, avec un plafond de joueurs modifiable. « Remplacer » coupe un lien qui circule trop sans exclure les inscrits. Changer `BETTER_AUTH_SECRET` oblige à remplacer les liens pour pouvoir les recopier.

## Participants
Dans `/admin`, la liste des joueurs montre leur groupe (modifiable), se filtre par groupe et permet de chercher, renommer et supprimer un compte. La suppression efface aussi ses parties, points et défis, libère sa place et demande une identification de moins de 10 minutes.

Pour écarter quelqu'un sans changer le lien du groupe : supprimer son compte, puis activer « Valider les nouveaux » sur le lien. Chaque arrivée attend alors l'accord d'un responsable, qui doit vérifier qui se cache derrière le pseudo.

## Thèmes de fête
Dans `/admin`, « Thème de fête » : Nouvel An, Pâques, Pentecôte, Noël ou aucun. Toucher un thème l'affiche en aperçu sur cet appareil ; le bouton l'active pour tout le monde (les appareils déjà ouverts le voient au prochain chargement).

Pour chaque fête, on peut ajouter une annonce et des dates (heure de Paris). Une programmation passe avant le choix à la main ; deux périodes ne peuvent pas se chevaucher. Sans dates, rien ne s'active ni ne s'éteint tout seul.

La bannière propose le quiz de la fête (jusqu'à 10 questions publiées, tous niveaux, choisies d'après leur référence biblique : voir `PASSAGES_FETE` dans `packages/game/src/fetes.ts`) et l'envoi des vœux sur WhatsApp : un lien vers `/voeux/<fête>` dont l'aperçu est l'image des vœux (`apps/web/public/voeux`). Un score d'au moins 8 sur 10 déclenche feux d'artifice et étoiles, fête ou pas. Ces images sont fixes, sans l'annonce, et contiennent l'année et l'adresse du site. Les refaire chaque année et après un changement de domaine : « Partager ou enregistrer l'image », convertir en JPEG sous 600 Ko (limite de WhatsApp), remplacer le fichier, et mettre à jour la page `.html` voisine, en augmentant le numéro `?v=` (aussi dans `Fete.tsx`) pour que WhatsApp relise l'aperçu. Décor dans `apps/web/src/Fete.tsx` et `fete.css` ; les animations sont coupées pour qui les a réduites sur son appareil.

## Récupération de compte
Un joueur crée un code personnel (haché en base, à usage unique, remplacé à chaque utilisation). Il permet de retrouver le compte sur un autre appareil et déconnecte les anciens. Un responsable peut en créer un pour un joueur qui n'en a pas.

## Jeu
- Importer les questions (export CSV de l'ancienne base, à ne jamais mettre dans le dépôt) : `DATABASE_URL=... node db/importer-questions.mjs questions.csv`. Relancer ne crée pas de doublons ; les questions importées sont publiées.
- Les questions viennent de la table `questions`, au statut `publie`, avec une `categorie_id` pour les classements par catégorie.
- Le serveur tire, chronomètre et corrige (`apps/api/src/jeu.ts`). La bonne réponse ne part qu'après la réponse.
- Défi : 10 questions identiques, chacun joue quand il veut, 3 jours pour accepter puis 3 jours pour jouer.
- Classement : seule la première fois qu'une question est posée dans le mois peut rapporter des points.

## Lire le passage
Le texte affiché est la Louis Segond 1910 (domaine public, source eBible.org `fraLSG_usfm.zip`), un fichier JSON par livre dans `apps/web/public/bible`.

## Données personnelles\nPage `/confidentialite`, case d'accord à l'entrée, suppression chaque nuit des joueurs sans connexion depuis 12 mois. L'adresse de contact est le secret `CONTACT_EMAIL` (le dépôt est public).

## Lancer en local
1. `npm ci`
2. Copier `apps/api/.dev.vars.example` en `apps/api/.dev.vars` et le remplir (`openssl rand -hex 32` pour les secrets).
3. `DATABASE_URL=... node db/migrer.mjs`
4. `npm run build -w @quiz/web && npm run dev -w @quiz/api`, puis ouvrir http://localhost:8787

Tous les contrôles : `DATABASE_URL_TEST=... npm run check` (utiliser une base jetable : les tests l'effacent).

## Mettre à jour un site déjà en ligne
`DATABASE_URL=... node db/migrer.mjs` **avant** `npm run build -w @quiz/web && npm run deploy -w @quiz/api`.

## Mise en ligne
1. Créer un projet Neon (région Europe), puis lancer les migrations avec son adresse.
2. Créer un compte Cloudflare, mettre l'adresse publique du site dans `APP_URL` (`apps/api/wrangler.jsonc`).
3. Dans `apps/api` : `npx wrangler secret put DATABASE_URL`, puis `BETTER_AUTH_SECRET` et `ADMIN_SETUP_TOKEN`.
4. `npm run build -w @quiz/web && npm run deploy -w @quiz/api`
5. Ouvrir `/admin`, « Première installation », puis supprimer le secret `ADMIN_SETUP_TOKEN`.

L'adresse du site doit être définitive avant de créer une passkey : une passkey est liée à son domaine.

## Reste à faire avant d'inviter les jeunes
- Recueillir l'accord écrit des parents des moins de 15 ans avant de leur envoyer le lien.\n- Faire relire la page `/confidentialite` par un responsable.
- Ajouter une clé de secours dans `/admin`, « Mes clés d'accès » (autre appareil ou autre gestionnaire de mots de passe).
