USE supervision;

-- Ajout non destructif : les préférences et mesures existantes sont conservées.
CREATE TABLE IF NOT EXISTS preferences_jauges (
    preference_id INT NOT NULL PRIMARY KEY,
    borne_min DOUBLE NOT NULL,
    borne_max DOUBLE NOT NULL,
    seuil_avertissement_pct TINYINT UNSIGNED NOT NULL DEFAULT 15,
    date_modification TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        ON UPDATE CURRENT_TIMESTAMP,
    CONSTRAINT fk_preferences_jauges_affichage
        FOREIGN KEY (preference_id)
        REFERENCES preferences_affichage(id)
        ON DELETE CASCADE
);
