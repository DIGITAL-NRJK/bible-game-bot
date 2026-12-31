-- Un lien par groupe, sans date de fin. Le code est gardé chiffré pour pouvoir recopier le lien.
alter table invitations alter column expire_le drop not null;
alter table invitations add column code_chiffre text;
alter table invitations drop constraint invitations_max_utilisations_check;
alter table invitations add constraint invitations_max_utilisations_check check (max_utilisations between 1 and 300);
