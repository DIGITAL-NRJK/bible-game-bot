-- « Valider les nouveaux » par lien, groupe de chaque nouveau joueur et code de récupération (gardé haché).
alter table invitations add column validation boolean not null default false;
alter table "user" add column "invitationId" uuid references invitations (id) on delete set null;
alter table "user" add column "enAttente" boolean not null default false;
alter table "user" add column "codeRecuperation" text unique;
