const express = require("express");
const router = express.Router();
const db = require("../src/config");

const taillesAutorisees = new Set([
    "auto",
    "compact",
    "standard",
    "demi",
    "large",
    "plein"
]);

function verifierConnexion(req, res, next) {
    if (!req.session?.utilisateur) {
        return res.status(401).json({ error: "Vous devez être connecté." });
    }
    next();
}

router.get("/", verifierConnexion, async (req, res) => {
    try {
        const [tailles] = await db.query(
            `SELECT p.id AS preference_id,
                    COALESCE(t.taille, 'auto') AS taille
             FROM preferences_affichage p
             LEFT JOIN preferences_tailles_affichage t
                ON t.preference_id = p.id
             WHERE p.utilisateur_id = ?
             ORDER BY p.id`,
            [req.session.utilisateur.id]
        );
        return res.json(tailles);
    } catch (error) {
        console.error("Erreur de lecture des tailles d'affichage :", error);
        return res.status(500).json({
            error: "Impossible de lire les tailles d'affichage."
        });
    }
});

router.put("/:id", verifierConnexion, async (req, res) => {
    const preferenceId = Number(req.params.id);
    const { taille } = req.body;

    if (
        !Number.isInteger(preferenceId) || preferenceId <= 0 ||
        !taillesAutorisees.has(taille)
    ) {
        return res.status(400).json({ error: "Taille d'affichage invalide." });
    }

    try {
        const [resultat] = await db.query(
            `INSERT INTO preferences_tailles_affichage (preference_id, taille)
             SELECT id, ?
             FROM preferences_affichage
             WHERE id = ? AND utilisateur_id = ?
             ON DUPLICATE KEY UPDATE taille = VALUES(taille)`,
            [taille, preferenceId, req.session.utilisateur.id]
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

        return res.json({ message: "Taille d'affichage enregistrée." });
    } catch (error) {
        console.error("Erreur d'enregistrement de la taille d'affichage :", error);
        return res.status(500).json({
            error: "Impossible d'enregistrer la taille d'affichage."
        });
    }
});

module.exports = router;
