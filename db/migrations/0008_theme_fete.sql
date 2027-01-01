-- Réglages communs à tout le site, modifiables dans /admin (pour l'instant : le thème de fête).
create table reglages_site (
  cle text primary key,
  valeur text not null
);
