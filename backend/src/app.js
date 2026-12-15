const express = require("express");
const cors = require("cors");
const session = require("express-session");
const MySQLStore = require("express-mysql-session")(session);
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");

const modbusRoutes = require("../routes/modbus.route");
const automateRoutes = require("../routes/automate.route");
const db = require("./config");

const app = express();

// Vérifie que l'utilisateur est connecté
function verifierConnexion(req, res, next) {
    if (!req.session?.utilisateur) {
        return res.status(401).json({
            error: "Vous devez être connecté."
        });
    }

    next();
}

// Vérifie que l'utilisateur est administrateur
function verifierAdmin(req, res, next) {
    if (req.session?.utilisateur?.role !== "admin") {
        return res.status(403).json({
            error: "Accès réservé aux administrateurs."
        });
    }

    next();
}

app.use(cors({
    origin: [
        "http://127.0.0.1:5500",
        "http://localhost:5500"
    ],
    credentials: true
}));
app.use(express.json());

// Stockage des sessions dans MariaDB
const sessionStore = new MySQLStore({
    host: process.env.DB_HOST || "localhost",
    port: Number(process.env.DB_PORT) || 3306,
    user: process.env.DB_USER || "supervision",
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || "supervision"
});

app.use(session({
    name: "supervision.sid",
    secret: process.env.SESSION_SECRET,
    store: sessionStore,
    resave: false,
    saveUninitialized: false,
    cookie: {
        httpOnly: true,
        sameSite: "lax",
        secure: false,
        maxAge: 2 * 60 * 60 * 1000
    }
}));

// Les droits d’une session existante suivent les changements de compte.
app.use("/api", async (req, res, next) => {
    const utilisateur = req.session.utilisateur;
    if (!utilisateur) return next();

    const [[compte]] = await db.query(
        "SELECT identifiant, role, actif FROM utilisateurs WHERE id = ?",
        [utilisateur.id]
    );
    if (!compte?.actif) {
        return req.session.destroy(error => {
            if (error) return next(error);
            res.clearCookie("supervision.sid");
            res.status(401).json({ error: "Votre compte est désactivé."  });
        });
    }

    utilisateur.identifiant = compte.identifiant;
    utilisateur.role = compte.role;
    next();
});

const limiterConnexion = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false
});

// Vérifie que l'API fonctionne
app.get("/api/health", (req, res) => {
    res.json({
        status: "ok",
        message: "L'API fonctionne correctement"
    });
});

function codeAdminValide(code) {
    return Boolean(process.env.ADMIN_CREATION_SECRET) &&
        typeof code === "string" && code === process.env.ADMIN_CREATION_SECRET;
}

// Créer un compte

app.post("/api/utilisateurs", async (req, res) => {
    try {
        const { identifiant, motDePasse, role, secretAdmin } = req.body;

        // 1. Vérifier les données saisies
        if (
            typeof identifiant !== "string" ||
            typeof motDePasse !== "string" ||
            !identifiant.trim() ||
            identifiant.trim().length > 100 ||
            motDePasse.length < 8 ||
            Buffer.byteLength(motDePasse, "utf8") > 72
        ) {
            return res.status(400).json({
                error: "Identifiant invalide ou mot de passe de 8 caractères minimum requis."
            });
        }

        // 2. Vérifier le rôle choisi
        if (!["admin", "operateur"].includes(role)) {
            return res.status(400).json({
                error: "Le rôle doit être admin ou operateur."
            });
        }

        // 3. Le code secret est obligatoire uniquement pour un admin
        if (role === "admin") {
            if (
                !codeAdminValide(secretAdmin)
            ) {
                return res.status(403).json({
                    error: "Code secret administrateur incorrect."
                });
            }
        }

        // 4. Hasher le mot de passe avant de le stocker
        const hash = await bcrypt.hash(motDePasse, 12);

        // 5. Créer le compte ; la base vérifie l'unicité de l'identifiant
        await db.query(
            `INSERT INTO utilisateurs
                (identifiant, password_hash, role, actif)
             VALUES (?, ?, ?, TRUE)`,
            [identifiant.trim(), hash, role]
        );

        return res.status(201).json({
            message: "Compte créé avec succès.",
            identifiant: identifiant.trim(),
            role
        });

    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return res.status(409).json({
                error: "Cet identifiant est déjà utilisé."
            });
        }

        console.error("Erreur lors de la création du compte :", error);

        return res.status(500).json({
            error: "Impossible de créer le compte."
        });
    }
});

/* =====================================================
   CONSULTER LA LISTE DES UTILISATEURS
===================================================== */

app.get(
    "/api/utilisateurs",
    verifierConnexion,
    verifierAdmin,
    async (req, res) => {
        try {
            const [utilisateurs] = await db.query(
                `SELECT
                    id,
                    identifiant,
                    role,
                    actif,
                    date_creation,
                    date_modification
                 FROM utilisateurs
                 ORDER BY id ASC`
            );

            return res.json(utilisateurs);

        } catch (error) {
            console.error(
                "Erreur lors de la récupération des utilisateurs :",
                error
            );

            return res.status(500).json({
                error: "Impossible de récupérer les utilisateurs."
            });
        }
    }
);

/* =====================================================
   MODIFIER UN UTILISATEUR
===================================================== */

app.put(
    "/api/utilisateurs/:id",
    verifierConnexion,
    verifierAdmin,
    async (req, res) => {
        try {
            const utilisateurId = Number(req.params.id);
            const { identifiant, role, actif } = req.body;

            if (
                !Number.isInteger(utilisateurId) ||
                utilisateurId <= 0 ||
                typeof identifiant !== "string" ||
                !identifiant.trim() ||
                identifiant.trim().length > 100 ||
                !["admin", "operateur", "utilisateur"].includes(role) ||
                typeof actif !== "boolean"
            ) {
                return res.status(400).json({
                    error: "Données de modification invalides."
                });
            }

            // Empêcher un administrateur de désactiver son propre compte
            if (
                utilisateurId === req.session.utilisateur.id &&
                (role !== "admin" || actif !== true)
            ) {
                return res.status(400).json({
                    error: "Vous ne pouvez pas désactiver ou rétrograder votre propre compte."
                });
            }

            const [resultat] = await db.query(
                `UPDATE utilisateurs
                 SET identifiant = ?, role = ?, actif = ?
                 WHERE id = ?`,
                [identifiant.trim(), role, actif, utilisateurId]
            );

            if (resultat.affectedRows === 0) {
                const [existant] = await db.query(
                    "SELECT id FROM utilisateurs WHERE id = ?",
                    [utilisateurId]
                );

                if (existant.length === 0) {
                    return res.status(404).json({
                        error: "Utilisateur introuvable."
                    });
                }
            }

            return res.json({
                message: "Utilisateur modifié avec succès."
            });

        } catch (error) {
            if (error.code === "ER_DUP_ENTRY") {
                return res.status(409).json({
                    error: "Cet identifiant est déjà utilisé."
                });
            }

            console.error(
                "Erreur lors de la modification de l'utilisateur :",
                error
            );

            return res.status(500).json({
                error: "Impossible de modifier l'utilisateur."
            });
        }
    }
);

/* =====================================================
   SUPPRIMER UN UTILISATEUR
===================================================== */

app.delete(
    "/api/utilisateurs/:id",
    verifierConnexion,
    verifierAdmin,
    async (req, res) => {
        try {
            const utilisateurId = Number(req.params.id);

            if (
                !Number.isInteger(utilisateurId) ||
                utilisateurId <= 0
            ) {
                return res.status(400).json({
                    error: "Identifiant utilisateur invalide."
                });
            }

            // Empêcher la suppression de son propre compte
            if (utilisateurId === Number(req.session.utilisateur.id)) {
                return res.status(400).json({
                    error: "Vous ne pouvez pas supprimer votre propre compte."
                });
            }

            const [resultat] = await db.query(
                "DELETE FROM utilisateurs WHERE id = ?",
                [utilisateurId]
            );

            if (resultat.affectedRows === 0) {
                return res.status(404).json({
                    error: "Utilisateur introuvable."
                });
            }

            return res.json({
                message: "Utilisateur supprimé avec succès."
            });

        } catch (error) {
            console.error(
                "Erreur lors de la suppression de l'utilisateur :",
                error
            );

            return res.status(500).json({
                error: "Impossible de supprimer l'utilisateur."
            });
        }
    }
);

// Connexion
app.post("/api/connexion", limiterConnexion, async (req, res) => {
    try {
        const { identifiant, motDePasse } = req.body;

        if (
            typeof identifiant !== "string" ||
            typeof motDePasse !== "string"
        ) {
            return res.status(400).json({
                error: "Identifiant et mot de passe requis."
            });
        }

        const [utilisateurs] = await db.query(
            `SELECT id, identifiant, password_hash, role, actif
             FROM utilisateurs
             WHERE identifiant = ?
             LIMIT 1`,
            [identifiant.trim()]
        );

        if (
            utilisateurs.length === 0 ||
            !utilisateurs[0].actif ||
            !(await bcrypt.compare(
                motDePasse,
                utilisateurs[0].password_hash
            ))
        ) {
            return res.status(401).json({
                error: "Identifiant ou mot de passe incorrect."
            });
        }

        const utilisateur = utilisateurs[0];

        req.session.regenerate((error) => {
            if (error) {
                console.error("Erreur de session :", error);
                return res.status(500).json({
                    error: "Impossible d'ouvrir la session."
                });
            }

            req.session.utilisateur = {
                id: utilisateur.id,
                identifiant: utilisateur.identifiant,
                role: utilisateur.role
            };

            req.session.save((saveError) => {
                if (saveError) {
                    console.error("Erreur de session :", saveError);
                    return res.status(500).json({
                        error: "Impossible d'enregistrer la session."
                    });
                }

                res.json({
                    message: "Connexion réussie.",
                    utilisateur: req.session.utilisateur
                });
            });
        });
    } catch (error) {
        console.error("Erreur lors de la connexion :", error);
        res.status(500).json({
            error: "Impossible de se connecter."
        });
    }
});

app.patch("/api/session/role", verifierConnexion, limiterConnexion, async (req, res) => {
    const { role, secretAdmin } = req.body ?? {};
    if (role !== "admin" && role !== "operateur") {
        return res.status(400).json({ error: "Rôle invalide." });
    }

    const id = req.session.utilisateur.id;
    const connexion = await db.getConnection();
    try {
        await connexion.beginTransaction();
        const [comptes] = await connexion.query(
            `SELECT id, identifiant, role, actif
             FROM utilisateurs
             WHERE id = ? OR (actif = TRUE AND role = 'admin')
             FOR UPDATE`,
            [id]
        );
        const compte = comptes.find(utilisateur => utilisateur.id === id);
        const admins = comptes.filter(utilisateur => utilisateur.actif && utilisateur.role === "admin");
        if (!compte?.actif || !["admin", "operateur"].includes(compte.role) || compte.role === role) {
            return res.status(409).json({ error: "Ce changement de rôle est indisponible." });
        }

        if (role === "admin") {
            if (!codeAdminValide(secretAdmin)) {
                return res.status(401).json({ error: "Code de création administrateur incorrect." });
            }
        } else if (admins.length <= 1) {
            return res.status(409).json({ error: "Le dernier administrateur actif doit conserver son rôle." });
        }

        await connexion.query("UPDATE utilisateurs SET role = ? WHERE id = ?", [role, id]);
        await connexion.commit();
        await new Promise((resolve, reject) => {
            req.session.regenerate(error => error ? reject(error) : resolve());
        });
        req.session.utilisateur = { id, identifiant: compte.identifiant, role };
        await new Promise((resolve, reject) => {
            req.session.save(error => error ? reject(error) : resolve());
        });
        res.json({ utilisateur: req.session.utilisateur });
    } finally {
        await connexion.rollback().finally(() => connexion.release());
    }
});

/* =====================================================
   MODIFIER LE MOT DE PASSE DU COMPTE CONNECTÉ
===================================================== */

app.put(
    "/api/mot-de-passe",
    verifierConnexion,
    async (req, res) => {
        try {
            const { ancienMotDePasse, nouveauMotDePasse } = req.body;

            if (
                typeof ancienMotDePasse !== "string" ||
                typeof nouveauMotDePasse !== "string" ||
                !ancienMotDePasse ||
                nouveauMotDePasse.length < 8 ||
                Buffer.byteLength(nouveauMotDePasse, "utf8") > 72
            ) {
                return res.status(400).json({
                    error: "Données invalides. Le nouveau mot de passe doit contenir au moins 8 caractères et ne pas dépasser 72 octets."
                });
            }

            const utilisateurId = req.session.utilisateur.id;

            // Récupérer le mot de passe actuellement enregistré
            const [utilisateurs] = await db.query(
                `SELECT password_hash
                 FROM utilisateurs
                 WHERE id = ? AND actif = TRUE
                 LIMIT 1`,
                [utilisateurId]
            );

            if (utilisateurs.length === 0) {
                return res.status(404).json({
                    error: "Compte utilisateur introuvable ou désactivé."
                });
            }

            // Vérifier l'ancien mot de passe
            const ancienMotDePasseValide = await bcrypt.compare(
                ancienMotDePasse,
                utilisateurs[0].password_hash
            );

            if (!ancienMotDePasseValide) {
                return res.status(401).json({
                    error: "Le mot de passe actuel est incorrect."
                });
            }

            // Empêcher de réutiliser le même mot de passe
            if (ancienMotDePasse === nouveauMotDePasse) {
                return res.status(400).json({
                    error: "Le nouveau mot de passe doit être différent de l'ancien."
                });
            }

            // Hasher le nouveau mot de passe
            const nouveauHash = await bcrypt.hash(
                nouveauMotDePasse,
                12
            );

            // Mettre à jour uniquement le compte connecté
            const [resultat] = await db.query(
                `UPDATE utilisateurs
                 SET password_hash = ?
                 WHERE id = ? AND actif = TRUE`,
                [nouveauHash, utilisateurId]
            );

            if (resultat.affectedRows === 0) {
                return res.status(404).json({
                    error: "Impossible de modifier le mot de passe du compte."
                });
            }

            return res.json({
                message: "Votre mot de passe a été modifié avec succès."
            });

        } catch (error) {
            console.error(
                "Erreur lors du changement de mot de passe :",
                error
            );

            return res.status(500).json({
                error: "Impossible de modifier le mot de passe."
            });
        }
    }
);

// Vérifier la session en cours
app.get("/api/session", (req, res) => {
    if (!req.session.utilisateur) {
        return res.status(401).json({
            error: "Vous devez être connecté."
        });
    }

    res.json({
        utilisateur: req.session.utilisateur
    });
});

// Déconnexion
app.post("/api/deconnexion", (req, res, next) => {
    req.session.destroy((error) => {
        if (error) {
            return next(error);
        }

        res.clearCookie("supervision.sid");
        res.json({
            message: "Déconnexion réussie."
        });
    });
});

// Routes existantes des automates
app.use("/api/automates", verifierConnexion, automateRoutes);
app.use("/api/automates", verifierConnexion, modbusRoutes);

// GET /api/variables : toutes les variables
app.get("/api/variables", verifierConnexion, async (req, res) => {
    try {
        const [variables] = await db.query(
            `SELECT
                v.id,
                v.automate_id,
                v.nom,
                v.adresse_registre,
                v.type_registre,
                v.type_donnee,
                v.intervalle_ms,
                v.unite,
                v.actif,
                v.archivee,
                v.date_creation,
                (
                    SELECT m.valeur
                    FROM mesures m
                    WHERE m.variable_id = v.id
                    ORDER BY m.date_mesure DESC, m.id DESC
                    LIMIT 1
                ) AS derniere_valeur,
                (
                    SELECT m.date_mesure
                    FROM mesures m
                    WHERE m.variable_id = v.id
                    ORDER BY m.date_mesure DESC, m.id DESC
                    LIMIT 1
                ) AS date_derniere_mesure
             FROM variables v
             ORDER BY v.automate_id, v.id`
        );

        res.json(variables);
    } catch (error) {
        console.error(
            "Erreur lors de la récupération des variables :",
            error
        );

        res.status(500).json({
            error: "Impossible de récupérer les variables"
        });
    }
});

/* =====================================================
   HISTORIQUE DES MESURES D'UNE VARIABLE
===================================================== */

app.get(
    "/api/variables/:id/mesures",
    verifierConnexion,
    async (req, res) => {
        const variableId = Number(req.params.id);
        const toutes = req.query.toutes === "1";
        const periodeMinutes = Number(req.query.periode_minutes ?? 60);

        if (
            !Number.isInteger(variableId) ||
            variableId <= 0 ||
            (!toutes && (
                !Number.isInteger(periodeMinutes) ||
                periodeMinutes < 1 ||
                periodeMinutes > 525600
            ))
        ) {
            return res.status(400).json({
                error: "Identifiant ou période invalide."
            });
        }

        try {
            const [variables] = await db.query(
                "SELECT id FROM variables WHERE id = ?",
                [variableId]
            );

            if (variables.length === 0) {
                return res.status(404).json({
                    error: "Variable introuvable."
                });
            }

            let mesures;

            if (toutes) {
                // Récupération de toutes les mesures disponibles.
                [mesures] = await db.query(
                    `SELECT valeur, date_mesure
                     FROM mesures
                     WHERE variable_id = ?
                     ORDER BY date_mesure ASC, id ASC`,
                    [variableId]
                );
            } else {
                // Récupération sur une période définie.
                const dateDebut = new Date(
                    Date.now() - periodeMinutes * 60 * 1000
                );

                [mesures] = await db.query(
                    `SELECT valeur, date_mesure
                     FROM mesures
                     WHERE variable_id = ?
                       AND date_mesure >= ?
                     ORDER BY date_mesure ASC, id ASC
                     LIMIT 2000`,
                    [variableId, dateDebut]
                );
            }

            res.json(mesures);

        } catch (error) {
            console.error(
                "Erreur de récupération de l'historique :",
                error
            );

            res.status(500).json({
                error: "Impossible de récupérer les mesures historiques."
            });
        }
    }
);

/* =====================================================
   AFFICHAGES PERSONNALISÉS DU TABLEAU DE BORD
===================================================== */

// Types d'affichage autorisés
const typesAffichageAutorises = [
    "valeur",
    "carte",
    "jauge",
    "graphique",
    "etat"
];

async function typeAffichageCompatible(connexion, variableId, type) {
    if (type !== "etat") return true;
    const [[variable]] = await connexion.query(
        "SELECT type_donnee FROM variables WHERE id = ? AND archivee = FALSE",
        [variableId]
    );
    return variable?.type_donnee === "boolean";
}

// Récupérer tous les affichages de l'utilisateur connecté
app.get(
    "/api/preferences-affichage",
    verifierConnexion,
    async (req, res) => {
        try {
            const utilisateurId = req.session.utilisateur.id;

            const [affichages] = await db.query(
                `SELECT
                    p.id,
                    p.variable_id,
                    p.titre,
                    p.visible,
                    p.type_affichage,
                    p.ordre_affichage,
                    p.periode_minutes,
                    p.mode_axe_y,
                    p.minimum_axe_y,
                    p.maximum_axe_y,
                    v.nom AS nom_variable,
                    v.unite,
                    v.automate_id
                 FROM preferences_affichage p
                 INNER JOIN variables v ON v.id = p.variable_id
                 WHERE p.utilisateur_id = ?
                 ORDER BY p.ordre_affichage, p.id`,
                [utilisateurId]
            );

            res.json(affichages);
        } catch (error) {
            console.error(
                "Erreur de récupération des affichages :",
                error
            );

            res.status(500).json({
                error: "Impossible de récupérer les affichages."
            });
        }
    }
);

// Régler uniquement l’axe vertical d’un graphique appartenant à la session.
app.patch("/api/preferences-affichage/:id/axe-y", verifierConnexion, async (req, res) => {
    const id = Number(req.params.id);
    const { mode, min, max } = req.body ?? {};
    const automatique = mode === "auto";
    const manuelValide = mode === "manuel" && Number.isFinite(min) &&
        Number.isFinite(max) && min < max && Number.isFinite(max - min);

    if (!Number.isSafeInteger(id) || id <= 0 ||
        !(automatique ? min === null && max === null : manuelValide)) {
        return res.status(400).json({ error: "Échelle Y invalide." });
    }

    try {
        const [resultat] = await db.query(
            `UPDATE preferences_affichage
             SET mode_axe_y = ?, minimum_axe_y = ?, maximum_axe_y = ?
             WHERE id = ? AND utilisateur_id = ? AND type_affichage = 'graphique'`,
            [mode, min, max, id, req.session.utilisateur.id]
        );
        if (resultat.affectedRows === 0) {
            return res.status(404).json({ error: "Graphique introuvable." });
        }

        return res.json({ mode, min, max });
    } catch (error) {
        console.error("Erreur d’enregistrement de l’échelle Y :", error);
        return res.status(500).json({ error: "Impossible d’enregistrer l’échelle Y." });
    }
});

// Créer un nouvel affichage
app.post(
    "/api/preferences-affichage",
    verifierConnexion,
    async (req, res) => {
        const {
            variable_id,
            titre,
            visible = true,
            type_affichage = "carte",
            ordre_affichage,
            periode_minutes = 60
        } = req.body;

        const variableId = Number(variable_id);
        const ordre = ordre_affichage === undefined ? null : Number(ordre_affichage);
        const periode = Number(periode_minutes);

        if (
            !Number.isInteger(variableId) ||
            variableId <= 0 ||
            !typesAffichageAutorises.includes(type_affichage) ||
            ![true, false, 0, 1].includes(visible) ||
            (ordre !== null && (!Number.isInteger(ordre) || ordre < 0 || ordre > 2147483647)) ||
            !Number.isInteger(periode) ||
            periode < 1 ||
            periode > 525600 ||
            (titre != null &&
                (typeof titre !== "string" ||
                 titre.trim().length > 100))
        ) {
            return res.status(400).json({
                error: "Les paramètres de l'affichage sont invalides."
            });
        }

        try {
            if (!await typeAffichageCompatible(db, variableId, type_affichage)) {
                return res.status(400).json({ error: "Un état booléen requiert une variable booléenne." });
            }

            const [resultat] = await db.query(
                `INSERT INTO preferences_affichage
                    (
                        utilisateur_id,
                        variable_id,
                        titre,
                        visible,
                        type_affichage,
                        ordre_affichage,
                        periode_minutes
                    )
                 SELECT ?, id, ?, ?, ?, COALESCE(?, (
                    SELECT GREATEST(COALESCE(MAX(ordre_affichage), 0), 0) + 1
                    FROM preferences_affichage WHERE utilisateur_id = ?
                 )), ?
                 FROM variables
                 WHERE id = ?`,
                [
                    req.session.utilisateur.id,
                    titre?.trim() || null,
                    visible ? 1 : 0,
                    type_affichage,
                    ordre,
                    req.session.utilisateur.id,
                    periode,
                    variableId
                ]
            );

            if (resultat.affectedRows === 0) {
                return res.status(404).json({
                    error: "La variable demandée n'existe pas."
                });
            }

            res.status(201).json({
                message: "Affichage créé avec succès.",
                id: resultat.insertId
            });
        } catch (error) {
            if (error.code === "ER_DUP_ENTRY" && error.message.includes("uq_preferences_utilisateur_ordre")) {
                return res.status(409).json({ error: "Cet ordre d’affichage est déjà utilisé." });
            }

            console.error(
                "Erreur de création de l'affichage :",
                error
            );

            res.status(500).json({
                error: "Impossible de créer l'affichage."
            });
        }
    }
);

// Modifier plusieurs préférences d'affichage en une seule fois
app.put(
    "/api/preferences-affichage",
    verifierConnexion,
    async (req, res) => {
        const { preferences } = req.body;

        if (!Array.isArray(preferences)) {
            return res.status(400).json({
                error: "La liste des préférences est invalide."
            });
        }

        const variablesVues = new Set();

        for (const preference of preferences) {
            const variableId = Number(preference.variable_id);
            const ordre = Number(preference.ordre_affichage);

            if (
                !Number.isInteger(variableId) ||
                variableId <= 0 ||
                variablesVues.has(variableId) ||
                ![true, false, 0, 1].includes(preference.visible) ||
                !typesAffichageAutorises.includes(
                    preference.type_affichage
                ) ||
                !Number.isInteger(ordre) ||
                ordre < 0 || ordre > 2147483647
            ) {
                return res.status(400).json({
                    error: "Une ou plusieurs préférences sont invalides."
                });
            }

            variablesVues.add(variableId);
        }

        const connexion = await db.getConnection();

        try {
            await connexion.beginTransaction();

            const utilisateurId = req.session.utilisateur.id;

            if (variablesVues.size > 0) {
                // Libérer les positions en cours pour permettre un échange dans ce lot.
                await connexion.query(
                    `UPDATE preferences_affichage SET ordre_affichage = -id
                     WHERE utilisateur_id = ? AND variable_id IN (?)`,
                    [utilisateurId, [...variablesVues]]
                );
            }

            for (const preference of preferences) {
                const variableId = Number(preference.variable_id);

                // Vérifier que la variable existe
                const [variables] = await connexion.query(
                    "SELECT id FROM variables WHERE id = ?",
                    [variableId]
                );

                if (variables.length === 0) {
                    await connexion.rollback();

                    return res.status(404).json({
                        error: `La variable ${variableId} est introuvable.`
                    });
                }

                if (!await typeAffichageCompatible(connexion, variableId, preference.type_affichage)) {
                    await connexion.rollback();
                    return res.status(400).json({ error: "Un état booléen requiert une variable booléenne." });
                }

                // Modifier uniquement la préférence de cet utilisateur
                const [resultat] = await connexion.query(
                    `UPDATE preferences_affichage
                     SET
                        visible = ?,
                        type_affichage = ?,
                        ordre_affichage = ?
                     WHERE variable_id = ?
                       AND utilisateur_id = ?`,
                    [
                        preference.visible ? 1 : 0,
                        preference.type_affichage,
                        Number(preference.ordre_affichage),
                        variableId,
                        utilisateurId
                    ]
                );

                if (resultat.affectedRows === 0) {
                    const [existantes] = await connexion.query(
                        `SELECT id
                         FROM preferences_affichage
                         WHERE variable_id = ?
                           AND utilisateur_id = ?`,
                        [variableId, utilisateurId]
                    );

                    if (existantes.length === 0) {
                        await connexion.rollback();

                        return res.status(404).json({
                            error: `Aucune préférence trouvée pour la variable ${variableId}.`
                        });
                    }
                }
            }

            await connexion.commit();

            return res.json({
                message: "Préférences enregistrées avec succès."
            });

        } catch (error) {
            await connexion.rollback();

            if (error.code === "ER_DUP_ENTRY" && error.message.includes("uq_preferences_utilisateur_ordre")) {
                return res.status(409).json({ error: "Cet ordre d’affichage est déjà utilisé." });
            }

            console.error(
                "Erreur d'enregistrement des préférences :",
                error
            );

            return res.status(500).json({
                error: "Impossible d'enregistrer les préférences."
            });

        } finally {
            connexion.release();
        }
    }
);

// Modifier un affichage existant
app.put(
    "/api/preferences-affichage/:id",
    verifierConnexion,
    async (req, res) => {
        const affichageId = Number(req.params.id);

        if (!Number.isInteger(affichageId) || affichageId <= 0) {
            return res.status(400).json({
                error: "Identifiant d'affichage invalide."
            });
        }

        const {
            variable_id,
            titre,
            visible,
            type_affichage,
            ordre_affichage,
            periode_minutes
        } = req.body;

        const variableId = Number(variable_id);
        const ordre = Number(ordre_affichage);
        const periode = periode_minutes === undefined ? null : Number(periode_minutes);

        if (
            !Number.isInteger(variableId) ||
            variableId <= 0 ||
            !typesAffichageAutorises.includes(type_affichage) ||
            ![true, false, 0, 1].includes(visible) ||
            !Number.isInteger(ordre) ||
            ordre < 0 || ordre > 2147483647 ||
            (periode !== null && (!Number.isInteger(periode) || periode < 1 || periode > 525600)) ||
            (titre != null &&
                (typeof titre !== "string" ||
                 titre.trim().length > 100))
        ) {
            return res.status(400).json({
                error: "Les paramètres de l'affichage sont invalides."
            });
        }

        try {
            if (!await typeAffichageCompatible(db, variableId, type_affichage)) {
                return res.status(400).json({ error: "Un état booléen requiert une variable booléenne." });
            }

            const [resultat] = await db.query(
                `UPDATE preferences_affichage p
                 INNER JOIN variables v ON v.id = ?
                 SET
                    p.variable_id = v.id,
                    p.titre = ?,
                    p.visible = ?,
                    p.type_affichage = ?,
                    p.ordre_affichage = ?,
                    p.periode_minutes = COALESCE(?, p.periode_minutes)
                 WHERE p.id = ?
                   AND p.utilisateur_id = ?`,
                [
                    variableId,
                    titre?.trim() || null,
                    visible ? 1 : 0,
                    type_affichage,
                    ordre,
                    periode,
                    affichageId,
                    req.session.utilisateur.id
                ]
            );

            if (resultat.affectedRows === 0) {
                const [existants] = await db.query(
                    `SELECT id
                     FROM preferences_affichage
                     WHERE id = ?
                       AND utilisateur_id = ?`,
                    [
                        affichageId,
                        req.session.utilisateur.id
                    ]
                );

                if (existants.length === 0) {
                    return res.status(404).json({
                        error: "Affichage introuvable."
                    });
                }

                const [variables] = await db.query(
                    "SELECT id FROM variables WHERE id = ?",
                    [variableId]
                );

                if (variables.length === 0) {
                    return res.status(404).json({
                        error: "La variable demandée n'existe pas."
                    });
                }
            }

            res.json({
                message: "Affichage modifié avec succès."
            });
        } catch (error) {
            if (error.code === "ER_DUP_ENTRY" && error.message.includes("uq_preferences_utilisateur_ordre")) {
                return res.status(409).json({ error: "Cet ordre d’affichage est déjà utilisé." });
            }

            console.error(
                "Erreur de modification de l'affichage :",
                error
            );

            res.status(500).json({
                error: "Impossible de modifier l'affichage."
            });
        }
    }
);

// Supprimer un affichage sans supprimer ses mesures
app.delete(
    "/api/preferences-affichage/:id",
    verifierConnexion,
    async (req, res) => {
        const affichageId = Number(req.params.id);

        if (!Number.isInteger(affichageId) || affichageId <= 0) {
            return res.status(400).json({
                error: "Identifiant d'affichage invalide."
            });
        }

        try {
            const [resultat] = await db.query(
                `DELETE FROM preferences_affichage
                 WHERE id = ?
                   AND utilisateur_id = ?`,
                [
                    affichageId,
                    req.session.utilisateur.id
                ]
            );

            if (resultat.affectedRows === 0) {
                return res.status(404).json({
                    error: "Affichage introuvable."
                });
            }

            res.json({
                message: "Affichage supprimé avec succès."
            });
        } catch (error) {
            console.error(
                "Erreur de suppression de l'affichage :",
                error
            );

            res.status(500).json({
                error: "Impossible de supprimer l'affichage."
            });
        }
    }
);

module.exports = app;
