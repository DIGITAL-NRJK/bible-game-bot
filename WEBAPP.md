# WebApp Quiz biblique

Application privée pour un groupe de jeunes. Socle : connexion et invitations. Les quiz viennent ensuite.

## Dossiers
- `apps/web` : interface React
- `apps/api` : Cloudflare Worker (API, connexion)
- `packages/game` : règles de jeu
- `db/` : schéma Neon et migrations
- la racine : bot Telegram (encore sur Supabase)

## Invitations
Dans `/admin`, un lien par groupe, sans date de fin, avec un plafond de joueurs modifiable. « Remplacer » coupe un lien qui circule trop sans exclure les inscrits. Changer `BETTER_AUTH_SECRET` oblige à remplacer les liens pour pouvoir les recopier.

## Données personnelles\nPage `/confidentialite`, case d'accord à l'entrée, suppression chaque nuit des joueurs sans connexion depuis 12 mois. L'adresse de contact est le secret `CONTACT_EMAIL` (le dépôt est public).\n\n## Lancer en local
1. `npm ci`
2. Copier `apps/api/.dev.vars.example` en `apps/api/.dev.vars` et le remplir (`openssl rand -hex 32` pour les secrets).
3. `DATABASE_URL=... node db/migrer.mjs`
4. `npm run build -w @quiz/web && npm run dev -w @quiz/api`, puis ouvrir http://localhost:8787

Tous les contrôles : `DATABASE_URL_TEST=... npm run check` (utiliser une base jetable : les tests l'effacent).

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
