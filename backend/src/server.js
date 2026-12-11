require("dotenv").config();

const app = require("./app");
const { lireAutomates } = require("./poller");
const historiqueRoutes = require("./historique.route");
const jaugeRoutes = require("../routes/jauge.route");
const tailleAffichageRoutes = require("../routes/taille-affichage.route");
const db = require("./config");

const PORT = process.env.PORT || 3000;

app.use("/api/historique", historiqueRoutes);

async function demarrerServeur() {
    await db.query("ALTER TABLE variables ADD COLUMN IF NOT EXISTS archivee BOOLEAN NOT NULL DEFAULT FALSE");

    const [[typeAffichage]] = await db.query(`
        SELECT COLUMN_TYPE AS definition
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'preferences_affichage' AND COLUMN_NAME = 'type_affichage'
    `);
    if (typeAffichage && !typeAffichage.definition.includes("'etat'")) {
        await db.query(`
            ALTER TABLE preferences_affichage
            MODIFY COLUMN type_affichage ENUM('valeur', 'carte', 'jauge', 'graphique', 'etat')
                NOT NULL DEFAULT 'carte'
        `);
        await db.query(`
            UPDATE preferences_affichage p
            INNER JOIN variables v ON v.id = p.variable_id
            SET p.type_affichage = 'etat'
            WHERE p.type_affichage = 'carte' AND v.type_donnee = 'boolean'
        `);
    }

    await db.query(`
        ALTER TABLE preferences_affichage
            ADD COLUMN IF NOT EXISTS titre VARCHAR(100) DEFAULT NULL,
            ADD COLUMN IF NOT EXISTS periode_minutes INT NOT NULL DEFAULT 60,
            ADD INDEX IF NOT EXISTS idx_preferences_utilisateur_ordre (utilisateur_id, ordre_affichage),
            ADD INDEX IF NOT EXISTS idx_preferences_variable (variable_id),
            ADD COLUMN IF NOT EXISTS mode_axe_y ENUM('auto', 'manuel') DEFAULT NULL,
            ADD COLUMN IF NOT EXISTS minimum_axe_y DOUBLE DEFAULT NULL,
            ADD COLUMN IF NOT EXISTS maximum_axe_y DOUBLE DEFAULT NULL
    `);

    await db.query("ALTER TABLE preferences_affichage DROP INDEX IF EXISTS uq_utilisateur_variable");

    const [indexOrdre] = await db.query(`
        SHOW INDEX FROM preferences_affichage WHERE Key_name = 'uq_preferences_utilisateur_ordre'
    `);
    if (indexOrdre.length === 0) {
        // Réparer les doublons en conservant l’ordre existant, départagé par l’identifiant.
        await db.query(`
            UPDATE preferences_affichage p
            INNER JOIN (
                SELECT id, ROW_NUMBER() OVER (PARTITION BY utilisateur_id ORDER BY ordre_affichage, id) AS position
                FROM preferences_affichage
                WHERE utilisateur_id IN (
                    SELECT utilisateur_id FROM preferences_affichage
                    GROUP BY utilisateur_id, ordre_affichage HAVING COUNT(*) > 1
                )
            ) rang ON rang.id = p.id
            SET p.ordre_affichage = rang.position
        `);
        await db.query(`
            ALTER TABLE preferences_affichage
            ADD UNIQUE INDEX IF NOT EXISTS uq_preferences_utilisateur_ordre (utilisateur_id, ordre_affichage)
        `);
    }

    // Migration additive et idempotente : aucune donnée existante n'est supprimée.
    await db.query(`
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
        )
    `);

    // Stockage séparé et additif des tailles d'affichage personnalisées.
    await db.query(`
        CREATE TABLE IF NOT EXISTS preferences_tailles_affichage (
            preference_id INT NOT NULL PRIMARY KEY,
            taille ENUM('auto', 'compact', 'standard', 'large', 'plein', 'demi')
                NOT NULL DEFAULT 'auto',
            date_modification TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
                ON UPDATE CURRENT_TIMESTAMP,
            CONSTRAINT fk_tailles_affichage_preference
                FOREIGN KEY (preference_id)
                REFERENCES preferences_affichage(id)
                ON DELETE CASCADE
        )
    `);

    const [[typeTaille]] = await db.query(`
        SELECT COLUMN_TYPE AS definition
        FROM information_schema.COLUMNS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'preferences_tailles_affichage' AND COLUMN_NAME = 'taille'
    `);
    if (!typeTaille.definition.includes("'demi'")) {
        await db.query(`
            ALTER TABLE preferences_tailles_affichage
            MODIFY COLUMN taille ENUM('auto', 'compact', 'standard', 'large', 'plein', 'demi')
                NOT NULL DEFAULT 'auto'
        `);
    }

    app.use("/api/jauges", jaugeRoutes);
    app.use("/api/tailles-affichage", tailleAffichageRoutes);

    app.listen(PORT, "0.0.0.0", () => {
        console.log(`Serveur démarré sur le port ${PORT}`);

        lireAutomates();
        setInterval(lireAutomates, 500);
    });
}

demarrerServeur().catch(error => {
    console.error("Impossible de préparer le schéma des affichages :", error);
    process.exitCode = 1;
});
