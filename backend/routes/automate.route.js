const express = require("express");
const router = express.Router();

function verifierAdmin(req, res, next) {
    if (!req.session?.utilisateur) {
        return res.status(401).json({
            error: "Vous devez être connecté."
        });
    }

    if (req.session.utilisateur.role !== "admin") {
        return res.status(403).json({
            error: "Accès réservé aux administrateurs."
        });
    }

    next();
}

const db = require("../src/config");

// GET /api/automates : récupérer tous les automates
router.get("/", async (req, res) => {
    try {
        const [automates] = await db.query(
            `SELECT id, nom, adresse_ip, port_modbus, unite_id, actif, date_creation
             FROM automates
             ORDER BY id`
        );

        res.json(automates);
    } catch (error) {
        console.error("Erreur lors de la récupération :", error);
        res.status(500).json({
            error: "Impossible de récupérer les automates"
        });
    }
});

// POST /api/automates : ajouter un automate
router.post("/", verifierAdmin, async (req, res) => {
    try {
        const {
            nom,
            adresse_ip,
            port_modbus = 502,
            unite_id = 1,
            actif = true
        } = req.body;

        // Vérifier les champs obligatoires
        if (
            typeof nom !== "string" || !nom.trim() ||
            typeof adresse_ip !== "string" || !adresse_ip.trim()
        ) {
            return res.status(400).json({
                error: "Le nom et l'adresse IP sont obligatoires"
            });
        }

        // Vérifier les paramètres numériques
        if (
            !Number.isInteger(port_modbus) ||
            port_modbus < 1 || port_modbus > 65535 ||
            !Number.isInteger(unite_id) ||
            unite_id < 0 || unite_id > 255 ||
            typeof actif !== "boolean"
        ) {
            return res.status(400).json({
                error: "Paramètres de connexion invalides"
            });
        }

        // Insérer l'automate dans MariaDB
        const [result] = await db.query(
            `INSERT INTO automates
                (nom, adresse_ip, port_modbus, unite_id, actif)
             VALUES (?, ?, ?, ?, ?)`,
            [nom.trim(), adresse_ip.trim(), port_modbus, unite_id, actif]
        );

        res.status(201).json({
            message: "Automate ajouté avec succès",
            id: result.insertId
        });
    } catch (error) {
        console.error("Erreur lors de l'ajout :", error);
        res.status(500).json({
            error: "Impossible d'ajouter l'automate"
        });
    }
});


// PUT /api/automates/:id : modifier un automate
router.put("/:id", verifierAdmin, async (req, res) => {
    try {
        const automateId = Number(req.params.id);

        const {
            nom,
            adresse_ip,
            port_modbus,
            unite_id,
            actif
        } = req.body;

        if (
            !Number.isInteger(automateId) ||
            automateId <= 0 ||
            typeof nom !== "string" ||
            !nom.trim() ||
            nom.trim().length > 100 ||
            typeof adresse_ip !== "string" ||
            !adresse_ip.trim() ||
            adresse_ip.trim().length > 45 ||
            !Number.isInteger(port_modbus) ||
            port_modbus < 1 ||
            port_modbus > 65535 ||
            !Number.isInteger(unite_id) ||
            unite_id < 0 ||
            unite_id > 255 ||
            typeof actif !== "boolean"
        ) {
            return res.status(400).json({
                error: "Données de modification invalides."
            });
        }

        const [resultat] = await db.query(
            `UPDATE automates
             SET nom = ?, adresse_ip = ?, port_modbus = ?,
                 unite_id = ?, actif = ?
             WHERE id = ?`,
            [
                nom.trim(),
                adresse_ip.trim(),
                port_modbus,
                unite_id,
                actif,
                automateId
            ]
        );

        if (resultat.affectedRows === 0) {
            const [existant] = await db.query(
                "SELECT id FROM automates WHERE id = ?",
                [automateId]
            );

            if (existant.length === 0) {
                return res.status(404).json({
                    error: "Automate introuvable."
                });
            }
        }

        return res.json({
            message: "Automate modifié avec succès."
        });

    } catch (error) {
        console.error("Erreur lors de la modification :", error);

        return res.status(500).json({
            error: "Impossible de modifier l'automate."
        });
    }
});


// DELETE /api/automates/:id : supprimer un automate
router.delete("/:id", verifierAdmin, async (req, res) => {
    try {
        const automateId = Number(req.params.id);

        if (!Number.isInteger(automateId) || automateId <= 0) {
            return res.status(400).json({
                error: "Identifiant d'automate invalide."
            });
        }

        // Vérifier que l'automate existe
        const [automates] = await db.query(
            "SELECT id, nom FROM automates WHERE id = ?",
            [automateId]
        );

        if (automates.length === 0) {
            return res.status(404).json({
                error: "Automate introuvable."
            });
        }

        // Suppression de l'automate
        // Les variables associées seront supprimées par ON DELETE CASCADE
        await db.query(
            "DELETE FROM automates WHERE id = ?",
            [automateId]
        );

        return res.json({
            message: "Automate et variables associées supprimés avec succès."
        });

    } catch (error) {
        console.error("Erreur lors de la suppression :", error);

        return res.status(500).json({
            error: "Impossible de supprimer l'automate."
        });
    }
});

/**
 * GET /api/automates/:id/variables
 * Récupérer les variables d'un automate
 */
router.get("/:id/variables", async (req, res) => {
    try {
        const automateId = Number(req.params.id);

        if (!Number.isInteger(automateId) || automateId <= 0) {
            return res.status(400).json({
                error: "Identifiant d'automate invalide"
            });
        }

        const [variables] = await db.query(
            `SELECT id, automate_id, nom, adresse_registre,
                    type_registre, type_donnee, unite, actif, date_creation,
                    intervalle_ms, grandeur, facteur_conversion,
                    offset_conversion, ecriture_autorisee
             FROM variables
             WHERE automate_id = ?
             ORDER BY id`,
            [automateId]
        );

        res.json(variables);
    } catch (error) {
        console.error("Erreur lors de la récupération des variables :", error);
        res.status(500).json({
            error: "Impossible de récupérer les variables"
        });
    }
});

/**
 * POST /api/automates/:id/variables
 * Ajouter une variable à un automate
 */
router.post("/:id/variables", verifierAdmin, async (req, res) => {
    try {
        const automateId = Number(req.params.id);

        const {
            nom,
            adresse_registre,
            type_registre = "holding",
            type_donnee = "uint16",
            unite = null,
            actif = true,
            intervalle_ms = 2000,
            grandeur = "autre",
            facteur_conversion = 1,
            offset_conversion = 0,
            ecriture_autorisee = false
        } = req.body;

        const typesRegistre = ["holding", "input", "coil", "discrete"];
        const typesDonnee = [
            "int16", "uint16", "int32", "uint32", "float32", "boolean"
        ];

        if (!Number.isInteger(automateId) || automateId <= 0) {
            return res.status(400).json({
                error: "Identifiant d'automate invalide"
            });
        }

        if (typeof nom !== "string" || !nom.trim()) {
            return res.status(400).json({
                error: "Le nom de la variable est obligatoire"
            });
        }

        if (
            !Number.isInteger(adresse_registre) ||
            adresse_registre < 0 ||
            adresse_registre > 65535
        ) {
            return res.status(400).json({
                error: "Adresse de registre invalide"
            });
        }

        if (!typesRegistre.includes(type_registre)) {
            return res.status(400).json({
                error: "Type de registre invalide"
            });
        }

        if (!typesDonnee.includes(type_donnee)) {
            return res.status(400).json({
                error: "Type de donnée invalide"
            });
        }

        if (typeof actif !== "boolean") {
            return res.status(400).json({
                error: "Le champ actif doit être un booléen"
            });
        }

        if (
            !Number.isInteger(intervalle_ms) ||
            intervalle_ms < 100 ||
            intervalle_ms > 86400000 ||
            typeof grandeur !== "string" ||
            !grandeur.trim() ||
            grandeur.trim().length > 50 ||
            typeof facteur_conversion !== "number" ||
            !Number.isFinite(facteur_conversion) ||
            typeof offset_conversion !== "number" ||
            !Number.isFinite(offset_conversion) ||
            typeof ecriture_autorisee !== "boolean"
        ) {
            return res.status(400).json({
                error: "Paramètres d'acquisition ou de conversion invalides"
            });
        }

        if (
            unite !== null &&
            (typeof unite !== "string" || unite.length > 30)
        ) {
            return res.status(400).json({
                error: "Unité invalide (30 caractères maximum)"
            });
        }

        // Vérifier que l'automate existe
        const [automates] = await db.query(
            "SELECT id FROM automates WHERE id = ?",
            [automateId]
        );

        if (automates.length === 0) {
            return res.status(404).json({
                error: "Automate introuvable"
            });
        }

        // Enregistrer la variable
        const [result] = await db.query(
            `INSERT INTO variables
                (automate_id, nom, adresse_registre, type_registre,
                 type_donnee, unite, actif, intervalle_ms, grandeur,
                 facteur_conversion, offset_conversion, ecriture_autorisee)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                automateId,
                nom.trim(),
                adresse_registre,
                type_registre,
                type_donnee,
                unite,
                actif,
                intervalle_ms,
                grandeur.trim(),
                facteur_conversion,
                offset_conversion,
                ecriture_autorisee
            ]
        );

        res.status(201).json({
            message: "Variable ajoutée avec succès",
            id: result.insertId
        });
    } catch (error) {
        console.error("Erreur lors de l'ajout de la variable :", error);
        res.status(500).json({
            error: "Impossible d'ajouter la variable"
        });
    }
});

// Modifier une variable sans effacer les mesures déjà historisées.
router.put("/:automateId/variables/:variableId", verifierAdmin, async (req, res) => {
    try {
        const automateId = Number(req.params.automateId);
        const variableId = Number(req.params.variableId);
        const {
            nom,
            adresse_registre,
            type_registre,
            type_donnee,
            unite = null,
            actif,
            intervalle_ms,
            grandeur,
            facteur_conversion,
            offset_conversion,
            ecriture_autorisee
        } = req.body;

        const typesRegistre = ["holding", "input", "coil", "discrete"];
        const typesDonnee = ["int16", "uint16", "int32", "uint32", "float32", "boolean"];

        if (
            !Number.isInteger(automateId) || automateId <= 0 ||
            !Number.isInteger(variableId) || variableId <= 0 ||
            typeof nom !== "string" || !nom.trim() || nom.trim().length > 100 ||
            !Number.isInteger(adresse_registre) || adresse_registre < 0 || adresse_registre > 65535 ||
            !typesRegistre.includes(type_registre) || !typesDonnee.includes(type_donnee) ||
            (unite !== null && (typeof unite !== "string" || unite.length > 30)) ||
            typeof actif !== "boolean" ||
            !Number.isInteger(intervalle_ms) || intervalle_ms < 100 || intervalle_ms > 86400000 ||
            typeof grandeur !== "string" || !grandeur.trim() || grandeur.trim().length > 50 ||
            typeof facteur_conversion !== "number" || !Number.isFinite(facteur_conversion) ||
            typeof offset_conversion !== "number" || !Number.isFinite(offset_conversion) ||
            typeof ecriture_autorisee !== "boolean"
        ) {
            return res.status(400).json({ error: "Paramètres de variable invalides." });
        }

        const [resultat] = await db.query(
            `UPDATE variables
             SET nom = ?, adresse_registre = ?, type_registre = ?,
                 type_donnee = ?, unite = ?, actif = ?, intervalle_ms = ?,
                 grandeur = ?, facteur_conversion = ?, offset_conversion = ?,
                 ecriture_autorisee = ?
             WHERE id = ? AND automate_id = ?`,
            [
                nom.trim(), adresse_registre, type_registre, type_donnee,
                unite, actif, intervalle_ms, grandeur.trim(),
                facteur_conversion, offset_conversion, ecriture_autorisee,
                variableId, automateId
            ]
        );

        if (resultat.affectedRows === 0) {
            const [existantes] = await db.query(
                "SELECT id FROM variables WHERE id = ? AND automate_id = ?",
                [variableId, automateId]
            );
            if (existantes.length === 0) {
                return res.status(404).json({ error: "Variable introuvable pour cet automate." });
            }
        }

        return res.json({ message: "Variable modifiée. Les mesures historiques ont été conservées." });
    } catch (error) {
        console.error("Erreur de modification de la variable :", error);
        return res.status(500).json({ error: "Impossible de modifier la variable." });
    }
});


/**
 * DELETE /api/automates/:automateId/variables/:variableId
 * Désactiver une variable sans supprimer son historique.
 */
router.delete(
    "/:automateId/variables/:variableId",
    verifierAdmin,
    async (req, res) => {
        try {
            const automateId = Number(req.params.automateId);
            const variableId = Number(req.params.variableId);

            if (
                !Number.isInteger(automateId) || automateId <= 0 ||
                !Number.isInteger(variableId) || variableId <= 0
            ) {
                return res.status(400).json({
                    error: "Identifiants invalides."
                });
            }

            const [variables] = await db.query(
                `SELECT id, nom, actif
                 FROM variables
                 WHERE id = ? AND automate_id = ?`,
                [variableId, automateId]
            );

            if (variables.length === 0) {
                return res.status(404).json({
                    error: "Variable introuvable pour cet automate."
                });
            }

            if (!variables[0].actif) {
                return res.json({
                    message: "Cette variable est déjà désactivée."
                });
            }

            await db.query(
                `UPDATE variables
                 SET actif = FALSE
                 WHERE id = ? AND automate_id = ?`,
                [variableId, automateId]
            );

            return res.json({
                message: "Variable désactivée. Son historique a été conservé."
            });

        } catch (error) {
            console.error(
                "Erreur de désactivation de la variable :",
                error
            );

            return res.status(500).json({
                error: "Impossible de désactiver la variable."
            });
        }
    }
);

module.exports = router;
