-- ============================================================
-- BIBLE GAME BOT — Phase 4 : Migration
-- Duels + Progressions (streaks, titres dynamiques)
-- ============================================================

-- ============================================================
-- TABLE : DUELS
-- ============================================================
CREATE TABLE IF NOT EXISTS duels (
    id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    id_session      UUID REFERENCES sessions(id) ON DELETE SET NULL,
    id_groupe       UUID NOT NULL REFERENCES groupes(id) ON DELETE CASCADE,
    id_joueur_1     UUID NOT NULL REFERENCES joueurs(id),
    id_joueur_2     UUID NOT NULL REFERENCES joueurs(id),
    points_mises    INTEGER NOT NULL DEFAULT 10,
    score_joueur_1  INTEGER NOT NULL DEFAULT 0,
    score_joueur_2  INTEGER NOT NULL DEFAULT 0,
    id_gagnant      UUID REFERENCES joueurs(id),
    statut          VARCHAR(20) NOT NULL DEFAULT 'en_attente',
    cree_le         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT joueurs_differents CHECK (id_joueur_1 != id_joueur_2)
);

CREATE INDEX IF NOT EXISTS idx_duels_groupe ON duels (id_groupe);
CREATE INDEX IF NOT EXISTS idx_duels_statut ON duels (statut) WHERE statut IN ('en_attente', 'en_cours');

-- ============================================================
-- TABLE : PROGRESSIONS (streaks, stats de duel par groupe)
-- ============================================================
CREATE TABLE IF NOT EXISTS progressions (
    id                  UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    id_joueur           UUID NOT NULL REFERENCES joueurs(id) ON DELETE CASCADE,
    id_groupe           UUID NOT NULL REFERENCES groupes(id) ON DELETE CASCADE,
    streak_actuelle     INTEGER NOT NULL DEFAULT 0,
    meilleure_streak    INTEGER NOT NULL DEFAULT 0,
    duels_gagnes        INTEGER NOT NULL DEFAULT 0,
    duels_perdus        INTEGER NOT NULL DEFAULT 0,
    jours_consecutifs   INTEGER NOT NULL DEFAULT 0,
    dernier_jour_joue   DATE,
    mis_a_jour_le       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT unique_progression UNIQUE (id_joueur, id_groupe)
);

CREATE INDEX IF NOT EXISTS idx_progressions_joueur ON progressions (id_joueur, id_groupe);
