-- ============================================================
-- BIBLE GAME BOT — Phase 3 : Migration
-- Exécute ce fichier dans l'éditeur SQL de Supabase
-- (après le schema de la Phase 2)
-- ============================================================

-- ============================================================
-- TABLE : SESSIONS (nouvelle)
-- ============================================================
CREATE TABLE IF NOT EXISTS sessions (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    id_groupe   UUID NOT NULL REFERENCES groupes(id) ON DELETE CASCADE,
    id_question UUID REFERENCES questions(id),
    type_jeu    VARCHAR(30) NOT NULL,
    statut      VARCHAR(20) NOT NULL DEFAULT 'en_cours',
    heure_debut TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    heure_fin   TIMESTAMPTZ,
    expire_a    TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '5 minutes')
);

CREATE INDEX IF NOT EXISTS idx_sessions_groupe ON sessions (id_groupe);

-- ============================================================
-- Ajouter session_en_cours au groupe
-- ============================================================
ALTER TABLE groupes ADD COLUMN IF NOT EXISTS session_en_cours_id UUID REFERENCES sessions(id) ON DELETE SET NULL;
ALTER TABLE groupes ADD COLUMN IF NOT EXISTS heure_ouverture TIME DEFAULT '06:00';
ALTER TABLE groupes ADD COLUMN IF NOT EXISTS heure_fermeture TIME DEFAULT '22:00';
ALTER TABLE groupes ADD COLUMN IF NOT EXISTS fuseau_horaire VARCHAR(50) DEFAULT 'Africa/Douala';

-- ============================================================
-- Ajouter id_session aux réponses
-- ============================================================
ALTER TABLE reponses ADD COLUMN IF NOT EXISTS id_session UUID REFERENCES sessions(id) ON DELETE SET NULL;

-- ============================================================
-- QUESTIONS "Qui suis-je ?" (avec indices progressifs)
-- ============================================================
INSERT INTO questions (type_jeu, contenu, options, reponse_correcte, reference_biblique, difficulte, categorie) VALUES

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai vécu dans le ventre d''un grand poisson pendant 3 jours", "Dieu m''a envoyé prêcher à Ninive mais j''ai fui vers Tarsis", "Je suis un prophète de l''Ancien Testament qui a appris l''obéissance", "Mon livre ne contient que 4 chapitres"]',
 'Jonas', 'Jonas 1-4', 2, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai été vendu par mes frères pour 20 pièces d''argent", "J''ai interprété les rêves du Pharaon en Égypte", "Je suis devenu gouverneur d''Égypte après avoir été esclave", "Mon père m''avait offert un manteau de plusieurs couleurs"]',
 'Joseph', 'Genèse 37-50', 2, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai combattu un géant avec une fronde et des pierres", "J''ai été berger avant de devenir roi d''Israël", "J''ai écrit de nombreux psaumes", "Mon fils Salomon a construit le Temple"]',
 'David', '1 Samuel 16-17', 2, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai conduit le peuple d''Israël hors d''Égypte", "Dieu m''a parlé depuis un buisson ardent", "J''ai reçu les dix commandements sur le mont Sinaï", "J''ai séparé la mer Rouge en deux"]',
 'Moïse', 'Exode 3-14', 1, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai construit un immense bateau sur ordre de Dieu", "J''ai rassemblé les animaux deux par deux", "J''ai survécu à un déluge qui a recouvert toute la terre", "Dieu a fait apparaître un arc-en-ciel après ma mission"]',
 'Noé', 'Genèse 6-9', 1, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai été jeté dans une fosse aux lions par jalousie", "Je suis connu pour ma fidélité dans la prière trois fois par jour", "J''ai interprété l''écriture sur le mur lors du festin de Belschatsar", "J''ai eu des visions prophétiques sur les royaumes à venir"]',
 'Daniel', 'Daniel 1-6', 2, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai marché sur l''eau puis j''ai coulé par manque de foi", "Jésus m''a dit : Tu es Pierre, et sur cette pierre je bâtirai mon Église", "J''ai renié Jésus trois fois avant le chant du coq", "J''ai prêché le jour de la Pentecôte"]',
 'Pierre', 'Matthieu 16:18', 2, 'Nouveau Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["Je persécutais les chrétiens avant ma conversion", "J''ai été aveuglé sur le chemin de Damas", "J''ai écrit la majorité des épîtres du Nouveau Testament", "J''ai fait plusieurs voyages missionnaires en Asie et en Europe"]',
 'Paul', 'Actes 9', 3, 'Nouveau Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["Ma force résidait dans mes cheveux", "J''ai tué un lion à mains nues", "J''ai été trahi par une femme nommée Dalila", "J''ai détruit le temple des Philistins en poussant les colonnes"]',
 'Samson', 'Juges 13-16', 2, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["Je suis née dans un pays étranger mais j''ai suivi ma belle-mère", "J''ai glané dans les champs de Boaz", "Je suis devenue l''arrière-grand-mère du roi David", "Un livre de la Bible porte mon nom"]',
 'Ruth', 'Ruth 1-4', 3, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai été appelé par Dieu quand j''étais encore enfant", "J''ai entendu une voix dans la nuit au temple", "J''ai oint les deux premiers rois d''Israël", "J''étais à la fois juge et prophète"]',
 'Samuel', '1 Samuel 1-3', 3, 'Ancien Testament'),

('qui_suis_je', 'Qui suis-je ?',
 '["J''ai demandé la sagesse plutôt que la richesse", "J''ai construit le premier Temple de Jérusalem", "J''ai écrit les Proverbes et le Cantique des Cantiques", "La reine de Saba est venue admirer ma sagesse"]',
 'Salomon', '1 Rois 3-10', 2, 'Ancien Testament');
