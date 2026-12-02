const express = require("express");
const router = express.Router();
const db = require("./config");

router.get("/variables/:id/mesures", async (req, res) => {
    if (!req.session?.utilisateur) {
        return res.status(401).json({ error: "Vous devez être connecté." });
    }

    const variableId = Number(req.params.id);
    if (!Number.isInteger(variableId) || variableId <= 0) {
        return res.status(400).json({ error: "Identifiant de variable invalide." });
    }

    const { date_debut: dateDebutTexte, date_fin: dateFinTexte } = req.query;
    const plagePersonnalisee = dateDebutTexte !== undefined || dateFinTexte !== undefined;

    try {
        const [variables] = await db.query(
            "SELECT id FROM variables WHERE id = ?",
            [variableId]
        );
        if (variables.length === 0) {
            return res.status(404).json({ error: "Variable introuvable." });
        }

        let mesures;
        if (plagePersonnalisee) {
            const dateDebut = new Date(dateDebutTexte);
            const dateFin = new Date(dateFinTexte);
            if (
                typeof dateDebutTexte !== "string" ||
                typeof dateFinTexte !== "string" ||
                !Number.isFinite(dateDebut.getTime()) ||
                !Number.isFinite(dateFin.getTime()) ||
                dateDebut > dateFin
            ) {
                return res.status(400).json({
                    error: "La plage de dates est invalide."
                });
            }

            [mesures] = await db.query(
                `SELECT valeur, date_mesure
                 FROM mesures
                 WHERE variable_id = ?
                   AND date_mesure >= ?
                   AND date_mesure <= ?
                 ORDER BY date_mesure ASC, id ASC
                 LIMIT 20000`,
                [variableId, dateDebut, dateFin]
            );
        } else if (req.query.toutes === "1") {
            [mesures] = await db.query(
                `SELECT valeur, date_mesure
                 FROM mesures
                 WHERE variable_id = ?
                 ORDER BY date_mesure ASC, id ASC`,
                [variableId]
            );
        } else {
            const periodeMinutes = Number(req.query.periode_minutes ?? 60);
            if (
                !Number.isInteger(periodeMinutes) ||
                periodeMinutes < 1 ||
                periodeMinutes > 525600
            ) {
                return res.status(400).json({ error: "Période invalide." });
            }

            const dateDebut = new Date(Date.now() - periodeMinutes * 60000);
            [mesures] = await db.query(
                `SELECT valeur, date_mesure
                 FROM mesures
                 WHERE variable_id = ? AND date_mesure >= ?
                 ORDER BY date_mesure ASC, id ASC
                 LIMIT 20000`,
                [variableId, dateDebut]
            );
        }

        return res.json(mesures);
    } catch (error) {
        console.error("Erreur de récupération de l'historique :", error);
        return res.status(500).json({
            error: "Impossible de récupérer les mesures historiques."
        });
    }
});

module.exports = router;
