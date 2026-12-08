-- Migration additive : conserve les préférences et mesures existantes.
CREATE TABLE IF NOT EXISTS preferences_tailles_affichage (
    preference_id INT NOT NULL PRIMARY KEY,
    taille ENUM('auto', 'compact', 'standard', 'large', 'plein')
        NOT NULL DEFAULT 'auto',
    date_modification TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_tailles_affichage_preference
        FOREIGN KEY (preference_id)
        REFERENCES preferences_affichage(id)
        ON DELETE CASCADE
);
