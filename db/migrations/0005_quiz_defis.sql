-- Formats à venir (plateau multijoueur). Convention : pour « ordre », options = la liste dans le bon ordre ;
-- pour « qui_suis_je », options = les indices ; pour « memorisation », options[0] = le verset à trous.
alter table questions drop constraint questions_type_jeu_check;
alter table questions add constraint questions_type_jeu_check
  check (type_jeu in ('qcm', 'qui_suis_je', 'memorisation', 'par_coeur', 'ordre', 'qui_a_dit'));

insert into categories (slug, nom, testament) values
  ('pentateuque', 'Pentateuque', 'ancien'), ('histoire', 'Histoire', 'ancien'),
  ('poesie-sagesse', 'Poésie et sagesse', 'ancien'), ('prophetes', 'Prophètes', 'ancien'),
  ('evangiles', 'Évangiles', 'nouveau'), ('actes', 'Actes', 'nouveau'),
  ('lettres', 'Lettres', 'nouveau'), ('apocalypse', 'Apocalypse', 'nouveau'),
  -- Questions qui ne portent pas sur un livre précis.
  ('ancien-divers', 'Ancien Testament : divers', 'ancien'), ('nouveau-divers', 'Nouveau Testament : divers', 'nouveau'),
  ('general', 'Général', null)
on conflict (slug) do nothing;

create table preferences (
  user_id text primary key references "user" (id) on delete cascade,
  recoit_defis boolean not null default true,
  dans_classements boolean not null default true
);

create table defis (
  id uuid primary key default gen_random_uuid(),
  createur_id text not null references "user" (id) on delete cascade,
  adversaire_id text not null references "user" (id) on delete cascade,
  theme text not null,
  niveau smallint not null check (niveau between 1 and 3),
  question_ids uuid[],
  statut text not null default 'en_attente' check (statut in ('en_attente', 'accepte', 'refuse', 'expire', 'termine')),
  cree_le timestamptz not null default now(),
  expire_le timestamptz not null,
  check (createur_id <> adversaire_id)
);
-- Un seul défi ouvert entre deux mêmes personnes, quel que soit le sens.
create unique index defis_paire_ouverte on defis (least(createur_id, adversaire_id), greatest(createur_id, adversaire_id))
  where statut in ('en_attente', 'accepte');
create index defis_createur on defis (createur_id);
create index defis_adversaire on defis (adversaire_id);

create table parties (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references "user" (id) on delete cascade,
  defi_id uuid references defis (id) on delete cascade,
  question_ids uuid[] not null,
  position smallint not null default 0,
  servie_le timestamptz,
  points integer not null default 0,
  bonnes smallint not null default 0,
  terminee_le timestamptz,
  cree_le timestamptz not null default now(),
  unique (defi_id, user_id)
);
create index parties_joueur on parties (user_id);

-- Une ligne par joueur, question et mois : seule la première fois qu'une question est posée compte.
create table points_classement (
  user_id text not null references "user" (id) on delete cascade,
  question_id uuid not null,
  mois date not null,
  partie_id uuid not null,
  categorie_id integer references categories (id),
  points integer not null default 0,
  primary key (user_id, question_id, mois)
);
create index points_mois on points_classement (mois);
