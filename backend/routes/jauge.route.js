const express = require("express");
const router = express.Router();
const db = require("../src/config");

function verifierConnexion(req, res, next) {
    if (!req.session?.utilisateur) {
        return res.status(401).json({ error: "Vous devez être connecté." });
    }
    next();
}

router.get("/", verifierConnexion, async (req, res) => {
    try {
        const [reglages] = await db.query(
            `SELECT p.id AS preference_id,
                    j.borne_min,
                    j.borne_max,
                    COALESCE(j.seuil_avertissement_pct, 15) AS seuil_avertissement_pct
             FROM preferences_affichage p
             LEFT JOIN preferences_jauges j ON j.preference_id = p.id
             WHERE p.utilisateur_id = ?
             ORDER BY p.id`,
            [req.session.utilisateur.id]
        );
        return res.json(reglages);
    } catch (error) {
        console.error("Erreur de lecture des réglages de jauge :", error);
        return res.status(500).json({ error: "Impossible de lire les réglages de jauge." });
    }
});

router.put("/:id", verifierConnexion, async (req, res) => {
    const preferenceId = Number(req.params.id);
    const { borne_min, borne_max, seuil_avertissement_pct } = req.body;

    if (
        !Number.isInteger(preferenceId) || preferenceId <= 0 ||
        typeof borne_min !== "number" || !Number.isFinite(borne_min) ||
        typeof borne_max !== "number" || !Number.isFinite(borne_max) ||
        borne_min >= borne_max ||
        !Number.isInteger(seuil_avertissement_pct) ||
        seuil_avertissement_pct < 1 || seuil_avertissement_pct > 49
    ) {
        return res.status(400).json({ error: "Bornes ou seuil de jauge invalides." });
    }

    try {
        const [resultat] = await db.query(
            `INSERT INTO preferences_jauges
                (preference_id, borne_min, borne_max, seuil_avertissement_pct)
             SELECT id, ?, ?, ?
             FROM preferences_affichage
             WHERE id = ? AND utilisateur_id = ?
             ON DUPLICATE KEY UPDATE
                borne_min = VALUES(borne_min),
                borne_max = VALUES(borne_max),
                seuil_avertissement_pct = VALUES(seuil_avertissement_pct)`,
            [
                borne_min,
                borne_max,
                seuil_avertissement_pct,
                preferenceId,
                req.session.utilisateur.id
            ]
        );

        if (resultat.affectedRows === 0) {
            const [existantes] = await db.query(
                "SELECT id FROM preferences_affichage WHERE id = ? AND utilisateur_id = ?",
                [preferenceId, req.session.utilisateur.id]
            );
            if (existantes.length === 0) {
                return res.status(404).json({ error: "Affichage introuvable." });
            }
        }

        return res.json({ message: "Bornes de jauge enregistrées." });
    } catch (error) {
        console.error("Erreur d'enregistrement des bornes de jauge :", error);
        return res.status(500).json({ error: "Impossible d'enregistrer les bornes de jauge." });
    }
});

module.exports = router;
