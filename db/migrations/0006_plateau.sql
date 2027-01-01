-- Catégories du Boss Final du plateau. Sans testament : absentes des choix « Toute la Bible » et par testament.
insert into categories (slug, nom, testament) values
  ('theologie', 'Théologie', null), ('histoire-eglise', 'Histoire de l''Église', null), ('peres-eglise', 'Pères de l''Église', null)
on conflict (slug) do nothing;
