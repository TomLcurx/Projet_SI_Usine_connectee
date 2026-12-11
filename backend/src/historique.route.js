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

    const exportComplet = req.query.export_csv === "1";
    const pagination = req.query.page !== undefined;
    const page = Number(req.query.page);
    const taillePage = 50;
    const instantaneFourni = req.query.avant_id;

    if ((pagination && (!Number.isSafeInteger(page) || page < 1 || exportComplet)) ||
        (instantaneFourni !== undefined &&
            (typeof instantaneFourni !== "string" || !/^\d{1,19}$/.test(instantaneFourni) ||
                BigInt(instantaneFourni) > 9223372036854775807n))) {
        return res.status(400).json({ error: "Pagination invalide." });
    }

    const filtres = ["variable_id = ?"];
    const valeurs = [variableId];
    if (plagePersonnalisee) {
        const dateDebut = new Date(dateDebutTexte);
        const dateFin = new Date(dateFinTexte);
        if (typeof dateDebutTexte !== "string" || typeof dateFinTexte !== "string" ||
            !Number.isFinite(dateDebut.getTime()) || !Number.isFinite(dateFin.getTime()) ||
            dateDebut > dateFin) {
            return res.status(400).json({ error: "La plage de dates est invalide." });
        }

        filtres.push("date_mesure >= ?", "date_mesure <= ?");
        valeurs.push(dateDebut, dateFin);
    } else if (req.query.toutes !== "1") {
        const periodeMinutes = Number(req.query.periode_minutes ?? 60);
        if (!Number.isInteger(periodeMinutes) || periodeMinutes < 1 || periodeMinutes > 525600) {
            return res.status(400).json({ error: "Période invalide." });
        }

        filtres.push("date_mesure >= ?");
        valeurs.push(new Date(Date.now() - periodeMinutes * 60000));
    }

    try {
        const [variables] = await db.query("SELECT id FROM variables WHERE id = ?", [variableId]);
        if (variables.length === 0) {
            return res.status(404).json({ error: "Variable introuvable." });
        }

        let instantane = instantaneFourni;
        if (pagination && instantane === undefined) {
            const [[ligne]] = await db.query("SELECT CAST(COALESCE(MAX(id), 0) AS CHAR) AS id FROM mesures");
            instantane = ligne.id;
        }
        if (instantane !== undefined && (pagination || exportComplet)) {
            filtres.push("id <= CAST(? AS UNSIGNED)");
            valeurs.push(instantane);
        }

        const source = `FROM mesures WHERE ${filtres.join(" AND ")}`;
        if (pagination) {
            const [[ligne]] = await db.query(`SELECT COUNT(*) AS total ${source}`, valeurs);
            const total = Number(ligne.total);
            const nombrePages = Math.ceil(total / taillePage);
            const pageActive = Math.min(page, Math.max(1, nombrePages));
            const [mesures] = await db.query(
                `SELECT valeur, date_mesure ${source}
                 ORDER BY date_mesure DESC, id DESC LIMIT ? OFFSET ?`,
                [...valeurs, taillePage, (pageActive - 1) * taillePage]
            );
            return res.json({ mesures, total, page: pageActive, nombrePages, avantId: instantane });
        }

        // Les appels existants du Dashboard attendent un tableau dans l’ordre chronologique.
        const limite = exportComplet || (!plagePersonnalisee && req.query.toutes === "1")
            ? ""
            : "LIMIT 20000";
        const [mesures] = await db.query(
            `SELECT valeur, date_mesure ${source}
             ORDER BY date_mesure ASC, id ASC ${limite}`,
            valeurs
        );
        return res.json(mesures);
    } catch (error) {
        console.error("Erreur de récupération de l'historique :", error);
        return res.status(500).json({
            error: "Impossible de récupérer les mesures historiques."
        });
    }
});

module.exports = router;
