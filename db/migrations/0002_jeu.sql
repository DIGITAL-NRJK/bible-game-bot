create table categories (
  id serial primary key,
  slug text not null unique,
  nom text not null,
  testament text check (testament in ('ancien', 'nouveau'))
);

create table questions (
  id uuid primary key default gen_random_uuid(),
  type_jeu text not null check (type_jeu in ('qcm', 'qui_suis_je', 'memorisation')),
  contenu text not null,
  options jsonb not null,
  reponse_correcte text not null,
  reference_biblique text,
  difficulte smallint not null check (difficulte between 1 and 3),
  categorie_id integer references categories (id),
  texte_contexte text,
  lien_bible text,
  statut text not null default 'brouillon' check (statut in ('brouillon', 'relu', 'publie')),
  cree_le timestamptz not null default now()
);
create index questions_jeu on questions (type_jeu, difficulte) where statut = 'publie';

create table invitations (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,
  libelle text not null check (char_length(libelle) <= 60),
  max_utilisations integer not null check (max_utilisations between 1 and 100),
  utilisations integer not null default 0 check (utilisations <= max_utilisations),
  expire_le timestamptz not null,
  revoquee boolean not null default false,
  cree_par text references "user" (id) on delete set null,
  cree_le timestamptz not null default now()
);

create table journal_admin (
  id bigserial primary key,
  user_id text references "user" (id) on delete set null,
  action text not null,
  cible text,
  le timestamptz not null default now()
);

-- Le bot et la WebApp vérifient ce rôle : seules ces trois valeurs existent.
alter table "user" add constraint user_role_valide check (role in ('joueur', 'animateur', 'admin'));
