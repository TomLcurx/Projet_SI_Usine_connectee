"use strict";

// En mode Docker, Nginx relaie /api vers le backend sur la même origine.
// Le port 5500 reste compatible avec Live Server en développement local.
const API_URL = window.location.port === "5500"
    ? "http://127.0.0.1:3000"
    : "";

/* =====================================================
   OUTILS COMMUNS
===================================================== */

async function envoyerRequete(url, options = {}) {
    const reponse = await fetch(`${API_URL}${url}`, {
        ...options,
        credentials: "include",
        headers: {
            "Content-Type": "application/json",
            ...(options.headers || {})
        }
    });

    const texte = await reponse.text();
    let donnees = {};

    try {
        donnees = texte ? JSON.parse(texte) : {};
    } catch {
        throw new Error("Le serveur a renvoyé une réponse invalide.");
    }

    if (!reponse.ok) {
        const erreur = new Error(
            donnees.message ||
            donnees.erreur ||
            donnees.error ||
            `Erreur du serveur (${reponse.status}).`
        );
        erreur.status = reponse.status;
        throw erreur;
    }

    return donnees;
}

const boutonMenuMobile = document.querySelector(".bouton-menu-mobile");

if (boutonMenuMobile) {
    const volet = document.querySelector("#navigation-laterale");
    const fond = document.querySelector(".fond-menu-mobile");
    const contenu = document.querySelector(".contenu-principal");
    const formatMobile = window.matchMedia("(max-width: 900px)");

    function afficherMenu(ouvert) {
        const mobile = formatMobile.matches;
        const visible = mobile && ouvert;
        document.body.classList.toggle("menu-mobile-ouvert", visible);
        boutonMenuMobile.setAttribute("aria-expanded", String(visible));
        boutonMenuMobile.setAttribute("aria-label", visible ? "Fermer le menu" : "Ouvrir le menu");
        volet.inert = mobile && !visible;
        contenu.inert = visible;
        fond.hidden = !visible;
    }

    function fermerMenu() {
        afficherMenu(false);
        boutonMenuMobile.focus();
    }

    boutonMenuMobile.addEventListener("click", () => {
        afficherMenu(boutonMenuMobile.getAttribute("aria-expanded") !== "true");
    });
    fond.addEventListener("click", fermerMenu);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && boutonMenuMobile.getAttribute("aria-expanded") === "true") {
            fermerMenu();
        }
    });
    formatMobile.addEventListener("change", () => afficherMenu(false));
    afficherMenu(false);
}

// Gestion du lien réservé aux administrateurs
const liensAdministration = document.querySelectorAll(
    "[data-admin-only]"
);

const iconeProfil = document.querySelector(".profil-utilisateur .icone-utilisateur");

if (liensAdministration.length > 0 || iconeProfil) {
    envoyerRequete("/api/session")
        .then(({ utilisateur }) => {
            const estAdministrateur =
                utilisateur?.role === "admin";

            if (iconeProfil && estAdministrateur) {
                iconeProfil.src = "../images/icone-administrateur.png";
            }

            liensAdministration.forEach(lien => {
                lien.hidden = !estAdministrateur;
            });
        })
        .catch(() => {
            liensAdministration.forEach(lien => {
                lien.hidden = true;
            });
        });
}

function afficherMessage(element, texte, erreur = false) {
    if (!element) return;

    element.textContent = texte;
    element.className = erreur ? "message erreur" : "message";
}

/* =====================================================
   CONNEXION
===================================================== */

const formulaireConnexion = document.querySelector("#form-connexion");

if (formulaireConnexion) {
    formulaireConnexion.addEventListener("submit", async (event) => {
        event.preventDefault();

        const identifiant =
            document.querySelector("#identifiant").value.trim();

        const motDePasse =
            document.querySelector("#motDePasse").value;

        const message =
            document.querySelector("#message-connexion");

        const bouton =
            formulaireConnexion.querySelector('button[type="submit"]');

        afficherMessage(message, "");

        bouton.disabled = true;
        bouton.textContent = "Connexion en cours...";

        try {
            await envoyerRequete(`/api/connexion`, {
                method: "POST",
                body: JSON.stringify({
                    identifiant,
                    motDePasse
                })
            });

            // Vérifier que la session est bien enregistrée.
            await envoyerRequete(`/api/session`);

            window.location.assign("pages/dashboard.html");

        } catch (erreur) {
            afficherMessage(
                message,
                erreur instanceof TypeError
                    ? "Impossible de joindre le serveur. Vérifiez que Docker et le backend sont démarrés."
                    : erreur.message,
                true
            );

            bouton.disabled = false;
            bouton.textContent = "Se connecter";
        }
    });
}

/* =====================================================
   CRÉATION DE PROFIL
===================================================== */

const formulaireCreation =
    document.querySelector("#form-creation-profil");

if (formulaireCreation) {
    const selectRole = document.querySelector("#role");
    const zoneCodeAdmin = document.querySelector("#zone-code-admin");
    const champSecret = document.querySelector("#secretAdmin");
    const champMotDePasse =
        document.querySelector("#nouveau-mot-de-passe");
    const champConfirmation =
        document.querySelector("#confirmation-mot-de-passe");
    const message = document.querySelector("#message-creation");
    const bouton =
        formulaireCreation.querySelector('button[type="submit"]');

    function actualiserRole() {
        const adminSelectionne = selectRole.value === "admin";

        zoneCodeAdmin.hidden = !adminSelectionne;
        champSecret.required = adminSelectionne;

        if (!adminSelectionne) {
            champSecret.value = "";
        }
    }

    selectRole.addEventListener("change", actualiserRole);
    actualiserRole();

    formulaireCreation.addEventListener("submit", async (event) => {
        event.preventDefault();

        afficherMessage(message, "");

        if (champMotDePasse.value !== champConfirmation.value) {
            afficherMessage(
                message,
                "Les deux mots de passe ne correspondent pas.",
                true
            );
            return;
        }

        const role = selectRole.value;

        const corps = {
            identifiant: document
                .querySelector("#nouvel-identifiant")
                .value.trim(),
            motDePasse: champMotDePasse.value,
            role
        };

        if (role === "admin") {
            corps.secretAdmin = champSecret.value;
        }

        bouton.disabled = true;
        bouton.textContent = "Création en cours...";

        try {
            await envoyerRequete(`/api/utilisateurs`, {
                method: "POST",
                body: JSON.stringify(corps)
            });

            await envoyerRequete(`/api/connexion`, {
                method: "POST",
                body: JSON.stringify({
                    identifiant: corps.identifiant,
                    motDePasse: corps.motDePasse
                })
            });

            // Le fichier dashboard.html se trouve dans le même dossier.
            window.location.assign("dashboard.html");

        } catch (erreur) {
            afficherMessage(
                message,
                erreur instanceof TypeError
                    ? "Impossible de joindre le serveur. Vérifiez que le backend est démarré."
                    : erreur.message,
                true
            );

            bouton.disabled = false;
            bouton.textContent = "Créer mon profil";
        }
    });
}

/* =====================================================
   TABLEAU DE BORD
===================================================== */

const etatApi = document.querySelector("#etat-api");
const nomUtilisateur = document.querySelector("#nom-utilisateur");
const roleUtilisateur = document.querySelector("#role-utilisateur");
const boutonDeconnexion =
    document.querySelector("#bouton-deconnexion");

const nombreAutomates = document.querySelector("#nombre-automates");
const nombreVariables = document.querySelector("#nombre-variables");
const statutServeur = document.querySelector("#statut-serveur");
const detailAutomates = document.querySelector("#detail-automates");
const etatGlobalAutomates = document.querySelector("#etat-global-automates");
const listeEtatsAutomates = document.querySelector("#liste-etats-automates");
const messageMesures = document.querySelector("#message-mesures");

function definirBadgeEtat(element, classe, libelle) {
    if (!element) return;
    element.className = `badge-etat ${classe}`;
    element.replaceChildren();
    element.appendChild(document.createElement("i"));
    const texte = document.createElement("span");
    texte.textContent = libelle;
    element.appendChild(texte);
}

function estActif(valeur) {
    return valeur === true || valeur === 1 || valeur === "1";
}

function actualiserEtatAutomates(automates, variables) {
    if (nombreAutomates) nombreAutomates.textContent = String(automates.length);
    if (listeEtatsAutomates) listeEtatsAutomates.replaceChildren();

    if (automates.length === 0) {
        if (detailAutomates) detailAutomates.textContent = "Aucun automate configuré";
        definirBadgeEtat(etatGlobalAutomates, "etat-neutre", "À configurer");
        return;
    }

    const maintenant = Date.now();
    const etats = automates.map(automate => {
        const variablesActives = variables.filter(variable =>
            Number(variable.automate_id) === Number(automate.id) &&
            estActif(variable.actif)
        );

        let classe = "etat-attente";
        let libelle = "En attente";
        if (!estActif(automate.actif)) {
            classe = "etat-neutre";
            libelle = "Désactivé";
        } else if (variablesActives.length === 0) {
            classe = "etat-neutre";
            libelle = "À configurer";
        } else {
            const dates = variablesActives.map(variable => {
                const date = variable.date_derniere_mesure
                    ? new Date(variable.date_derniere_mesure).getTime()
                    : NaN;
                const delaiMax = Math.max(
                    15000,
                    (Number(variable.intervalle_ms) || 2000) * 3
                );
                const age = maintenant - date;
                return {
                    existe: Number.isFinite(date),
                    recente: Number.isFinite(date) && age >= 0 && age <= delaiMax
                };
            });
            const recentes = dates.filter(date => date.recente).length;

            if (recentes === variablesActives.length) {
                classe = "etat-connecte";
                libelle = "Connecté";
            } else if (recentes > 0) {
                classe = "etat-attention";
                libelle = "Partiel";
            } else if (dates.some(date => date.existe)) {
                classe = "etat-hors-ligne";
                libelle = "Hors ligne";
            } else {
                const creation = new Date(automate.date_creation).getTime();
                const vientDEtreCree = Number.isFinite(creation) &&
                    maintenant - creation < 15000;
                classe = vientDEtreCree ? "etat-attente" : "etat-hors-ligne";
                libelle = vientDEtreCree ? "En attente" : "Aucune mesure";
            }
        }

        if (listeEtatsAutomates) {
            const ligne = document.createElement("div");
            ligne.className = "ligne-etat-automate";
            const nom = document.createElement("span");
            nom.className = "nom-etat-automate";
            nom.textContent = automate.nom;
            const badge = document.createElement("span");
            definirBadgeEtat(badge, classe, libelle);
            ligne.append(nom, badge);
            listeEtatsAutomates.appendChild(ligne);
        }

        return { classe, libelle, actif: estActif(automate.actif) };
    });

    const connectes = etats.filter(etat => etat.classe === "etat-connecte").length;
    const actifs = etats.filter(etat => etat.actif).length;
    const enAttente = etats.filter(etat => etat.classe === "etat-attente").length;

    if (detailAutomates) {
        detailAutomates.textContent = `${connectes} connecté(s) sur ${actifs} actif(s)`;
    }

    if (actifs === 0) {
        definirBadgeEtat(etatGlobalAutomates, "etat-neutre", "Aucun actif");
    } else if (connectes === actifs) {
        definirBadgeEtat(etatGlobalAutomates, "etat-connecte", "Tous connectés");
    } else if (connectes > 0) {
        definirBadgeEtat(etatGlobalAutomates, "etat-attention", "Partiel");
    } else if (enAttente > 0) {
        definirBadgeEtat(etatGlobalAutomates, "etat-attente", "En attente");
    } else {
        definirBadgeEtat(etatGlobalAutomates, "etat-hors-ligne", "Hors ligne");
    }
}

if (etatApi && nomUtilisateur) {
    initialiserDashboard();
}

async function initialiserDashboard() {
    // Vérification de la session.
    try {
        const donnees =
            await envoyerRequete(`/api/session`);

        const utilisateur = donnees.utilisateur;

        nomUtilisateur.textContent = utilisateur.identifiant;

        roleUtilisateur.textContent =
            utilisateur.role === "admin"
                ? "Administrateur"
                : utilisateur.role === "operateur"
                    ? "Opérateur"
                    : utilisateur.role;

    } catch (erreur) {
        if (Number(erreur.status) === 401) {
            window.location.href = "../index.html";
            return;
        }

        nomUtilisateur.textContent = "Session indisponible";
        roleUtilisateur.textContent = "Vérifiez le serveur";
        console.error("Erreur de session :", erreur);
        return;
    }

    // État du serveur.
    try {
        const donnees =
            await envoyerRequete(`/api/health`);

        if (donnees.status !== "ok") {
            throw new Error("API indisponible.");
        }

        etatApi.textContent = "Serveur opérationnel";
        etatApi.classList.add("api-en-ligne");
        etatApi.classList.remove("api-hors-ligne");
        statutServeur.textContent = "En ligne";
        statutServeur.dataset.etat = "en-ligne";

    } catch (erreur) {
        etatApi.textContent = "Serveur indisponible";
        etatApi.classList.add("api-hors-ligne");
        etatApi.classList.remove("api-en-ligne");
        statutServeur.textContent = "Hors ligne";
        statutServeur.dataset.etat = "hors-ligne";
        console.error("Erreur API :", erreur);
    }


    // Affichages personnalisés du tableau de bord
    const mesuresContainer = document.querySelector("#mesures-container");
    let actualisationMesuresEnCours = false;
    let signatureDernierAffichage = null;
    const etatsGraphiques = new Map();
    const dernierReleveGraphiqueParId = new Map();

    function obtenirEtatGraphique(affichage) {
        const id = Number(affichage.id);
        if (etatsGraphiques.has(id)) return etatsGraphiques.get(id);

        const cle = `dashboard:graphique:${id}`;
        let enregistre = {};
        try {
            enregistre = JSON.parse(localStorage.getItem(cle) || "{}") ?? {};
        } catch {
            enregistre = {};
        }

        const periodeParDefaut = Number(affichage.periode_minutes) || 60;
        const dureeMinutes = Number(enregistre.dureeMinutes);
        const minY = enregistre.minY === null || enregistre.minY === ""
            ? null
            : Number(enregistre.minY);
        const maxY = enregistre.maxY === null || enregistre.maxY === ""
            ? null
            : Number(enregistre.maxY);
        const etat = {
            dureeMinutes: Number.isInteger(dureeMinutes) &&
                dureeMinutes >= 1 && dureeMinutes <= 525600
                ? dureeMinutes
                : periodeParDefaut,
            minY: affichage.mode_axe_y ? affichage.minimum_axe_y : Number.isFinite(minY) ? minY : null,
            maxY: affichage.mode_axe_y ? affichage.maximum_axe_y : Number.isFinite(maxY) ? maxY : null
        };
        etatsGraphiques.set(id, etat);
        return etat;
    }

    function enregistrerEtatGraphique(id, etat) {
        try {
            localStorage.setItem(`dashboard:graphique:${Number(id)}`, JSON.stringify(etat));
        } catch {
            // Le réglage de l’axe Y reste enregistré côté serveur.
        }
    }

    function formaterValeurGraphique(valeur) {
        return Number(valeur).toLocaleString("fr-FR", { maximumFractionDigits: 2 });
    }

    function creerElementGraphique(nom, attributs, texte) {
        const element = document.createElementNS("http://www.w3.org/2000/svg", nom);
        Object.entries(attributs).forEach(([cle, valeur]) =>
            element.setAttribute(cle, String(valeur))
        );
        if (texte !== undefined) element.textContent = texte;
        return element;
    }

    function reduirePointsGraphique(points, maximum = 700) {
        if (points.length <= maximum) return points;

        const intervalle = (points.length - 2) / (maximum - 2);
        const reduits = [points[0]];
        let ancre = 0;

        for (let index = 0; index < maximum - 2; index += 1) {
            const debutMoyenne = Math.floor((index + 1) * intervalle) + 1;
            const finMoyenne = Math.min(
                Math.floor((index + 2) * intervalle) + 1,
                points.length
            );
            let moyenneX = 0;
            let moyenneY = 0;
            const nombreMoyenne = Math.max(1, finMoyenne - debutMoyenne);

            for (let i = debutMoyenne; i < finMoyenne; i += 1) {
                moyenneX += points[i].horodatage;
                moyenneY += points[i].valeur;
            }
            moyenneX /= nombreMoyenne;
            moyenneY /= nombreMoyenne;

            const debutCandidat = Math.floor(index * intervalle) + 1;
            const finCandidat = Math.min(
                Math.floor((index + 1) * intervalle) + 1,
                points.length - 1
            );
            const pointAncre = points[ancre];
            let aireMaximale = -1;
            let prochainAncre = debutCandidat;

            for (let i = debutCandidat; i < finCandidat; i += 1) {
                const point = points[i];
                const aire = Math.abs(
                    (pointAncre.horodatage - moyenneX) *
                    (point.valeur - pointAncre.valeur) -
                    (pointAncre.horodatage - point.horodatage) *
                    (moyenneY - pointAncre.valeur)
                );
                if (aire > aireMaximale) {
                    aireMaximale = aire;
                    prochainAncre = i;
                }
            }

            reduits.push(points[prochainAncre]);
            ancre = prochainAncre;
        }

        reduits.push(points[points.length - 1]);
        return reduits;
    }

    function creerSvgGraphique(points, affichage, unite, etat) {
        const dureeMs = etat.dureeMinutes * 60 * 1000;
        const finFenetre = points.reduce((fin, point) => {
            const horodatage = new Date(point.date).getTime();
            return Number.isFinite(horodatage) ? Math.max(fin, horodatage) : fin;
        }, Date.now());
        const debutFenetre = finFenetre - dureeMs;
        const pointsVisibles = points
            .map(point => ({ ...point, horodatage: new Date(point.date).getTime() }))
            .filter(point => Number.isFinite(point.horodatage) &&
                point.horodatage >= debutFenetre && point.horodatage <= finFenetre)
            .sort((a, b) => a.horodatage - b.horodatage);

        if (pointsVisibles.length < 2) return null;

        const valeurs = pointsVisibles.map(point => point.valeur);
        let minAuto = Math.min(...valeurs);
        let maxAuto = Math.max(...valeurs);
        if (minAuto === maxAuto) {
            const marge = Math.abs(minAuto) * 0.1 || 1;
            minAuto -= marge;
            maxAuto += marge;
        }

        let min = etat.minY ?? minAuto;
        let max = etat.maxY ?? maxAuto;
        if (etat.minY !== null && etat.maxY === null && min >= max) {
            max = min + Math.max(Math.abs(min) * 0.1, 1);
        } else if (etat.minY === null && etat.maxY !== null && max <= min) {
            min = max - Math.max(Math.abs(max) * 0.1, 1);
        } else if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) {
            min = minAuto;
            max = maxAuto;
        }

        const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        svg.setAttribute("viewBox", "0 0 640 280");
        svg.setAttribute("role", "img");
        svg.setAttribute("aria-label", `Évolution de ${affichage.titre || affichage.nom_variable || "la variable"}`);
        svg.classList.add("graphique-svg");

        const margeGauche = 72;
        const margeDroite = 14;
        const margeHaut = 14;
        const margeBas = 34;
        const largeur = 640 - margeGauche - margeDroite;
        const hauteur = 280 - margeHaut - margeBas;

        const definitions = creerElementGraphique("defs", {});
        const decoupage = creerElementGraphique("clipPath", {
            id: `decoupe-graphique-${affichage.id}`,
            clipPathUnits: "userSpaceOnUse"
        });
        decoupage.appendChild(creerElementGraphique("rect", {
            x: margeGauche,
            y: margeHaut,
            width: largeur,
            height: hauteur
        }));
        definitions.appendChild(decoupage);
        svg.appendChild(definitions);

        for (let index = 0; index <= 4; index += 1) {
            const ratio = index / 4;
            const y = margeHaut + ratio * hauteur;
            const valeurAxe = max - ratio * (max - min);
            svg.appendChild(creerElementGraphique("line", {
                x1: margeGauche, y1: y,
                x2: margeGauche + largeur, y2: y,
                class: "graphique-grille"
            }));
            svg.appendChild(creerElementGraphique("text", {
                x: margeGauche - 9, y: y + 4,
                "text-anchor": "end", class: "graphique-etiquette"
            }, `${formaterValeurGraphique(valeurAxe)}${unite ? ` ${unite}` : ""}`));
        }

        svg.appendChild(creerElementGraphique("line", {
            x1: margeGauche, y1: margeHaut,
            x2: margeGauche, y2: margeHaut + hauteur,
            class: "graphique-axe"
        }));
        svg.appendChild(creerElementGraphique("line", {
            x1: margeGauche, y1: margeHaut + hauteur,
            x2: margeGauche + largeur, y2: margeHaut + hauteur,
            class: "graphique-axe"
        }));

        const pointsTrace = reduirePointsGraphique(pointsVisibles);
        const coordonnees = pointsTrace.map(point => {
            const x = margeGauche +
                (point.horodatage - debutFenetre) / dureeMs * largeur;
            const yBrut = margeHaut + hauteur -
                (point.valeur - min) / (max - min) * hauteur;
            return `${x},${yBrut}`;
        }).join(" ");
        const ligne = creerElementGraphique("polyline", {
            points: coordonnees,
            fill: "none",
            class: "graphique-ligne",
            "stroke-linejoin": "round",
            "stroke-linecap": "round"
        });
        const zoneTrace = creerElementGraphique("g", {
            "clip-path": `url(#decoupe-graphique-${affichage.id})`
        });
        zoneTrace.appendChild(ligne);
        svg.appendChild(zoneTrace);
        const precisionTrace = pointsTrace.length < pointsVisibles.length
            ? " · tracé simplifié"
            : "";

        [0, 0.5, 1].forEach((ratio, index) => {
            const date = new Date(debutFenetre + ratio * dureeMs);
            const etiquette = date.toLocaleTimeString("fr-FR", {
                hour: "2-digit", minute: "2-digit"
            });
            svg.appendChild(creerElementGraphique("text", {
                x: margeGauche + ratio * largeur,
                y: margeHaut + hauteur + 22,
                "text-anchor": index === 0 ? "start" : index === 2 ? "end" : "middle",
                class: "graphique-etiquette"
            }, etiquette));
        });

        return {
            svg,
            legende: `${pointsVisibles.length} mesures${precisionTrace} sur ${etat.dureeMinutes} min · ` +
                `${unite ? `Unité : ${unite} · ` : ""}` +
                `Min. ${formaterValeurGraphique(min)}${unite ? ` ${unite}` : ""} · ` +
                `Max. ${formaterValeurGraphique(max)}${unite ? ` ${unite}` : ""}`
        };
    }

    function dessinerGraphique(carte, variable, affichage, etat) {
        const points = carte._pointsGraphique;
        if (!points) return;

        const zone = carte.querySelector(".zone-svg-graphique");
        const legende = carte.querySelector(".legende-graphique");
        const rendu = creerSvgGraphique(points, affichage, variable.unite || "", etat);
        if (rendu) {
            zone.replaceChildren(rendu.svg);
        } else {
            zone.replaceChildren();
        }
        legende.hidden = !rendu;
        legende.textContent = rendu?.legende ?? "";
    }

    async function chargerGraphique(carte, variable, affichage, etat) {
        const zone = carte.querySelector(".zone-svg-graphique");
        const legende = carte.querySelector(".legende-graphique");
        if (!zone || !legende) return false;

        const revision = (carte._revisionGraphique || 0) + 1;
        carte._revisionGraphique = revision;
        try {
            const historique = await envoyerRequete(
                `/api/historique/variables/${variable.id}/mesures?periode_minutes=${etat.dureeMinutes}`
            );
            if (carte._revisionGraphique !== revision) return false;

            const points = historique.map(mesure => ({
                valeur: Number(mesure.valeur),
                date: mesure.date_mesure
            })).filter(point => Number.isFinite(point.valeur));
            carte._pointsGraphique = points;
            dessinerGraphique(carte, variable, affichage, etat);
            return true;
        } catch (erreur) {
            if (carte._revisionGraphique !== revision) return false;
            const message = document.createElement("p");
            message.className = "message erreur";
            message.textContent = "Impossible de charger le graphique.";
            zone.replaceChildren(message);
            legende.hidden = true;
            console.error("Erreur de graphique :", erreur);
            return false;
        }
    }

    function actualiserVisuelJauge(carte, valeurBrute, unite, min, max, seuilPct) {
        if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max) return;
        const valeurDisponible = valeurBrute !== null && valeurBrute !== undefined &&
            Number.isFinite(Number(valeurBrute));
        const valeurCourante = Number(valeurBrute);
        const position = valeurDisponible
            ? (valeurCourante - min) / (max - min) * 100
            : 0;
        const horsBornes = valeurDisponible && (position < 0 || position > 100);
        let classeEtat = "etat-attente";
        let texteEtat = "En attente";
        if (valeurDisponible && horsBornes) {
            classeEtat = "etat-hors-ligne";
            texteEtat = valeurCourante < min ? "Sous la borne min." : "Au-dessus de la borne max.";
        } else if (valeurDisponible && (position <= seuilPct || position >= 100 - seuilPct)) {
            classeEtat = "etat-attention";
            texteEtat = "Zone de vigilance";
        } else if (valeurDisponible) {
            classeEtat = "etat-connecte";
            texteEtat = "Zone normale";
        }

        const barre = carte.querySelector(".jauge-barre");
        const marqueur = carte.querySelector(".jauge-marqueur");
        const badge = carte.querySelector(".badge-etat");
        const bornes = carte.querySelectorAll(".bornes-jauge span");
        if (!barre || !marqueur || !badge || bornes.length < 2) return;

        const orangeFin = 100 - seuilPct;
        barre.style.background =
            `linear-gradient(90deg, #f59e0b 0%, #f59e0b ${seuilPct}%, ` +
            `#22c55e ${seuilPct}%, #22c55e ${orangeFin}%, ` +
            `#f59e0b ${orangeFin}%, #f59e0b 100%)`;
        marqueur.style.left = `${Math.max(0, Math.min(100, position))}%`;
        marqueur.style.backgroundColor = horsBornes
            ? "#dc2626"
            : classeEtat === "etat-attention" ? "#d97706"
                : classeEtat === "etat-connecte" ? "#16a34a" : "#64748b";
        barre.setAttribute("aria-valuemin", String(min));
        barre.setAttribute("aria-valuemax", String(max));
        if (valeurDisponible) barre.setAttribute("aria-valuenow", String(valeurCourante));
        definirBadgeEtat(badge, classeEtat, texteEtat);
        bornes[0].textContent = `${formaterValeurGraphique(min)}${unite ? ` ${unite}` : ""}`;
        bornes[1].textContent = `${formaterValeurGraphique(max)}${unite ? ` ${unite}` : ""}`;
    }

    function mesureEstPerimee(variable) {
        const horodatage = Date.parse(variable.date_derniere_mesure);
        const intervalleMax = Math.max(15000, (Number(variable.intervalle_ms) || 2000) * 3);
        return !Number.isFinite(horodatage) || Date.now() - horodatage > intervalleMax;
    }

    function actualiserValeurCarte(element, variable, type) {
        const mesure = variable.derniere_valeur;
        const valeur = Number(mesure);
        const disponible = mesure != null && Number.isFinite(valeur);

        if (type === "etat") {
            if (variable.type_donnee !== "boolean" || !variable.actif || !disponible || mesureEstPerimee(variable) ||
                (valeur !== 0 && valeur !== 1)) {
                element.dataset.etatBooleen = "indisponible";
                element.textContent = "État indisponible";
                return;
            }

            element.dataset.etatBooleen = valeur === 1 ? "active" : "inactif";
            element.textContent = valeur === 1 ? "Activé" : "Non activé";
            return;
        }

        delete element.dataset.etatBooleen;
        const unite = variable.unite || "";
        element.textContent = disponible
            ? `${valeur.toLocaleString("fr-FR", { maximumFractionDigits: 2 })}${unite ? ` ${unite}` : ""}`
            : "En attente…";
    }

    function actualiserEtiquetteFraicheur(element, variable) {
        const horodatage = variable.date_derniere_mesure;
        if (!horodatage) {
            element.textContent = "Aucune mesure reçue";
            element.classList.add("mesure-perimee");
            element.hidden = false;
            return;
        }

        const date = new Date(horodatage);
        const mesurePerimee = mesureEstPerimee(variable);
        element.classList.toggle("mesure-perimee", mesurePerimee);
        element.hidden =
            element.dataset.typeAffichage === "valeur" && !mesurePerimee;
        element.textContent = `Dernier relevé : ${Number.isFinite(date.getTime())
            ? date.toLocaleString("fr-FR")
            : "date inconnue"}${mesurePerimee ? " · automate hors ligne" : ""}`;
    }

    async function actualiserMesures() {
        if (actualisationMesuresEnCours) return;
        actualisationMesuresEnCours = true;

        try {
            const [variables, preferences, automates, reglagesJauges, taillesAffichages] = await Promise.all([
                envoyerRequete("/api/variables"),
                envoyerRequete("/api/preferences-affichage"),
                envoyerRequete("/api/automates"),
                envoyerRequete("/api/jauges"),
                envoyerRequete("/api/tailles-affichage")
            ]);

            const reglagesJaugesParId = new Map(
                reglagesJauges.map(reglage => [
                    Number(reglage.preference_id),
                    reglage
                ])
            );
            const taillesAffichagesParId = new Map(
                taillesAffichages.map(reglage => [
                    Number(reglage.preference_id),
                    reglage.taille
                ])
            );

            actualiserEtatAutomates(automates, variables);

            if (nombreVariables) {
                nombreVariables.textContent = variables.filter(variable => !variable.archivee).length;
            }

            if (!mesuresContainer) return;

            const variablesParId = new Map(
                variables.map(variable => [
                    Number(variable.id),
                    variable
                ])
            );

            document.querySelectorAll("[data-fraicheur-variable]").forEach(element => {
                const variable = variablesParId.get(
                    Number(element.dataset.fraicheurVariable)
                );
                if (variable) actualiserEtiquetteFraicheur(element, variable);
            });

            const affichagesVisibles = preferences
                .filter(affichage => affichage.visible && !variablesParId.get(Number(affichage.variable_id))?.archivee)
                .sort((a, b) =>
                    Number(a.ordre_affichage) - Number(b.ordre_affichage) ||
                    Number(a.id) - Number(b.id)
                );

            const signatureAffichage = JSON.stringify({
                variables: variables.map(variable => [
                    variable.id,
                    variable.nom,
                    variable.unite,
                    variable.actif
                ]),
                preferences: affichagesVisibles.map(affichage => [
                    affichage.id,
                    affichage.titre,
                    affichage.variable_id,
                    affichage.type_affichage,
                    affichage.periode_minutes,
                    affichage.ordre_affichage,
                    affichage.visible
                ]),
                jauges: reglagesJauges.map(reglage => [
                    reglage.preference_id
                ]),
                tailles: taillesAffichages.map(reglage => [
                    reglage.preference_id,
                    reglage.taille
                ])
            });

            if (signatureAffichage === signatureDernierAffichage) {
                for (const carte of mesuresContainer.querySelectorAll(".carte-mesure")) {
                    const variable = variablesParId.get(Number(carte.dataset.variableId));
                    if (!variable) continue;

                    const valeur = carte.querySelector(".valeur-mesure");
                    const derniereValeur = variable.derniere_valeur;
                    if (valeur) actualiserValeurCarte(valeur, variable, carte.dataset.typeAffichage);

                    const actualite = carte.querySelector(".date-mesure");
                    if (actualite) actualiserEtiquetteFraicheur(actualite, variable);

                    if (carte.dataset.typeAffichage === "jauge") {
                        const formulaireReglages = carte.querySelector(".form-reglages-carte");
                        const min = Number(formulaireReglages?.elements.namedItem("min")?.value);
                        const max = Number(formulaireReglages?.elements.namedItem("max")?.value);
                        const seuilSaisi = Number(
                            formulaireReglages?.elements.namedItem("seuil")?.value
                        );
                        const seuil = Number.isInteger(seuilSaisi) && seuilSaisi >= 1 && seuilSaisi <= 49
                            ? seuilSaisi
                            : Number(carte.dataset.seuilAvertissement) || 15;
                        actualiserVisuelJauge(
                            carte, derniereValeur, variable.unite || "", min, max, seuil
                        );
                    }

                    if (carte.dataset.typeAffichage === "graphique") {
                        const affichageId = Number(carte.dataset.affichageId);
                        const signatureMesure = JSON.stringify([
                            variable.date_derniere_mesure,
                            variable.derniere_valeur
                        ]);
                        if (dernierReleveGraphiqueParId.get(affichageId) !== signatureMesure) {
                            const affichage = affichagesVisibles.find(
                                element => Number(element.id) === affichageId
                            );
                            const etat = obtenirEtatGraphique(affichage);
                            if (await chargerGraphique(carte, variable, affichage, etat)) {
                                dernierReleveGraphiqueParId.set(affichageId, signatureMesure);
                            }
                        }
                    }
                }
                return;
            }

            const nouveauContenu = document.createDocumentFragment();

            if (affichagesVisibles.length === 0) {
                mesuresContainer.replaceChildren();
                afficherMessage(
                    messageMesures,
                    preferences.length === 0
                        ? "Aucun affichage configuré. Rendez-vous dans Personnalisation pour en créer."
                        : "Tous les affichages sont masqués. Modifiez leur visibilité dans Personnalisation."
                );
                signatureDernierAffichage = signatureAffichage;
                return;
            }

            afficherMessage(
                messageMesures,
                "Affichages personnalisés · actualisation automatique"
            );

            for (const affichage of affichagesVisibles) {
                const variable = variablesParId.get(
                    Number(affichage.variable_id)
                );

                if (!variable) continue;

                const carte = document.createElement("article");
                const type = affichage.type_affichage;
                carte.dataset.affichageId = String(affichage.id);
                carte.dataset.variableId = String(variable.id);
                carte.dataset.typeAffichage = type;
                const tailleDemandee =
                    taillesAffichagesParId.get(Number(affichage.id)) || "plein";
                carte.className = `carte-mesure taille-affichage-${tailleDemandee}`;

                const titre = document.createElement("h3");
                titre.textContent =
                    affichage.titre?.trim() ||
                    affichage.nom_variable ||
                    variable.nom;

                const valeur = document.createElement("strong");
                valeur.className = "valeur-mesure";


                const derniereValeur = variable.derniere_valeur;
                const unite = variable.unite || "";

                actualiserValeurCarte(valeur, variable, type);

                const actualite = document.createElement("small");
                actualite.className = "date-mesure";
                actualite.dataset.fraicheurVariable = String(variable.id);
                actualite.dataset.typeAffichage = type;
                actualiserEtiquetteFraicheur(actualite, variable);
                carte.append(titre, valeur, actualite);

                if (type === "valeur") {
                    carte.classList.add("affichage-valeur");
                }

                if (type === "carte" || type === "etat") {
                    carte.classList.add(type === "etat" ? "affichage-etat" : "affichage-carte");
                }

                if (type === "jauge") {
                    carte.classList.add("affichage-jauge");

                    const zoneJauge = document.createElement("div");
                    zoneJauge.className = "jauge-zone";

                    const etiquetteEtatJauge = document.createElement("span");
                    etiquetteEtatJauge.className = "badge-etat etat-attente";
                    etiquetteEtatJauge.textContent = "En attente";
                    carte.appendChild(etiquetteEtatJauge);

                    const barre = document.createElement("div");
                    barre.className = "jauge-barre";
                    barre.setAttribute("role", "progressbar");
                    barre.setAttribute("aria-label", `Jauge ${titre.textContent}`);
                    const marqueur = document.createElement("span");
                    marqueur.className = "jauge-marqueur";
                    barre.appendChild(marqueur);
                    zoneJauge.appendChild(barre);

                    const legende = document.createElement("small");
                    legende.className = "legende-jauge";
                    const bornes = document.createElement("div");
                    bornes.className = "bornes-jauge";
                    const borneGauche = document.createElement("span");
                    const borneDroite = document.createElement("span");
                    bornes.append(borneGauche, borneDroite);

                    carte.append(zoneJauge, bornes, legende);

                    let minJauge = 0;
                    let maxJauge = 100;
                    let seuilJauge = 15;
                    try {
                        const reglage = reglagesJaugesParId.get(Number(affichage.id));
                        let min = Number(reglage?.borne_min);
                        let max = Number(reglage?.borne_max);
                        const bornesDefinies =
                            reglage?.borne_min !== null &&
                            reglage?.borne_min !== undefined &&
                            reglage?.borne_max !== null &&
                            reglage?.borne_max !== undefined &&
                            Number.isFinite(min) && Number.isFinite(max) && min < max;
                        const seuilPct = Number(reglage?.seuil_avertissement_pct) || 15;
                        seuilJauge = seuilPct;

                        if (!bornesDefinies) {
                            const historique = await envoyerRequete(
                                `/api/historique/variables/${variable.id}/mesures?periode_minutes=${Number(affichage.periode_minutes) || 60}`
                            );
                            const valeurs = historique.map(m => Number(m.valeur)).filter(Number.isFinite);
                            if (valeurs.length > 0) {
                                min = Math.min(...valeurs);
                                max = Math.max(...valeurs);
                                if (min === max) {
                                    const marge = Math.abs(min) * 0.2 || 1;
                                    min -= marge;
                                    max += marge;
                                }
                            } else {
                                min = 0;
                                max = 100;
                            }
                        }

                        minJauge = min;
                        maxJauge = max;

                        const valeurCourante = Number(derniereValeur);
                        const position = valeurDisponible
                            ? (valeurCourante - min) / (max - min) * 100
                            : 0;
                        const horsBornes = valeurDisponible && (position < 0 || position > 100);
                        let classeEtat = "etat-attente";
                        let texteEtat = "En attente";

                        if (valeurDisponible && horsBornes) {
                            classeEtat = "etat-hors-ligne";
                            texteEtat = valeurCourante < min ? "Sous la borne min." : "Au-dessus de la borne max.";
                        } else if (valeurDisponible && (position <= seuilPct || position >= 100 - seuilPct)) {
                            classeEtat = "etat-attention";
                            texteEtat = "Zone de vigilance";
                        } else if (valeurDisponible) {
                            classeEtat = "etat-connecte";
                            texteEtat = "Zone normale";
                        }

                        const positionAffichee = Math.max(0, Math.min(100, position));
                        const couleurMarqueur = horsBornes
                            ? "#dc2626"
                            : classeEtat === "etat-attention"
                                ? "#d97706"
                                : classeEtat === "etat-connecte"
                                    ? "#16a34a"
                                    : "#64748b";
                        const orangeFin = 100 - seuilPct;
                        barre.style.background =
                            `linear-gradient(90deg, #f59e0b 0%, #f59e0b ${seuilPct}%, ` +
                            `#22c55e ${seuilPct}%, #22c55e ${orangeFin}%, ` +
                            `#f59e0b ${orangeFin}%, #f59e0b 100%)`;
                        marqueur.style.left = `${positionAffichee}%`;
                        marqueur.style.backgroundColor = couleurMarqueur;
                        barre.setAttribute("aria-valuemin", String(min));
                        barre.setAttribute("aria-valuemax", String(max));
                        if (valeurDisponible) {
                            barre.setAttribute("aria-valuenow", String(valeurCourante));
                        }
                        definirBadgeEtat(etiquetteEtatJauge, classeEtat, texteEtat);

                        const afficherNombre = valeur => Number(valeur).toLocaleString(
                            "fr-FR",
                            { maximumFractionDigits: 2 }
                        );
                        borneGauche.textContent = `${afficherNombre(min)}${unite ? ` ${unite}` : ""}`;
                        borneDroite.textContent = `${afficherNombre(max)}${unite ? ` ${unite}` : ""}`;
                        legende.textContent = bornesDefinies
                            ? `Seuil orange : ${seuilPct} % à chaque extrémité`
                            : "Bornes proposées depuis l’historique ; modifiables dans Réglages.";
                    } catch (erreur) {
                        legende.textContent = "Réglages de jauge indisponibles.";
                        console.error("Erreur de jauge :", erreur);
                    }

                    carte.dataset.seuilAvertissement = String(seuilJauge);
                    const panneauReglages = document.createElement("details");
                    panneauReglages.className = "reglages-carte";
                    const boutonReglages = document.createElement("summary");
                    boutonReglages.className = "bouton-reglages-carte";
                    boutonReglages.textContent = "Réglages";
                    panneauReglages.appendChild(boutonReglages);

                    const formulaireReglages = document.createElement("form");
                    formulaireReglages.className = "form-reglages-carte";
                    formulaireReglages.innerHTML = `
                        <label>Minimum de la jauge
                            <input name="min" type="number" step="any" required>
                        </label>
                        <label>Maximum de la jauge
                            <input name="max" type="number" step="any" required>
                        </label>
                        <label>Seuil d’avertissement (%)
                            <input name="seuil" type="number" min="1" max="49" step="1" required>
                        </label>
                        <button type="submit">Enregistrer</button>
                        <small class="statut-reglages" aria-live="polite"></small>
                    `;
                    formulaireReglages.elements.namedItem("min").value = String(minJauge);
                    formulaireReglages.elements.namedItem("max").value = String(maxJauge);
                    formulaireReglages.elements.namedItem("seuil").value = String(seuilJauge);
                    formulaireReglages.addEventListener("submit", async event => {
                        event.preventDefault();
                        const min = Number(formulaireReglages.elements.namedItem("min").value);
                        const max = Number(formulaireReglages.elements.namedItem("max").value);
                        const seuil = Number(formulaireReglages.elements.namedItem("seuil").value);
                        const statut = formulaireReglages.querySelector(".statut-reglages");
                        const bouton = formulaireReglages.querySelector('button[type="submit"]');
                        if (!Number.isFinite(min) || !Number.isFinite(max) || min >= max ||
                            !Number.isInteger(seuil) || seuil < 1 || seuil > 49) {
                            statut.textContent = "Le minimum doit être inférieur au maximum et le seuil doit être un entier de 1 à 49 %.";
                            statut.classList.add("erreur-reglages");
                            return;
                        }

                        bouton.disabled = true;
                        statut.textContent = "Enregistrement…";
                        statut.classList.remove("erreur-reglages");
                        try {
                            await envoyerRequete(`/api/jauges/${affichage.id}`, {
                                method: "PUT",
                                body: JSON.stringify({
                                    borne_min: min,
                                    borne_max: max,
                                    seuil_avertissement_pct: seuil
                                })
                            });
                            minJauge = min;
                            maxJauge = max;
                            seuilJauge = seuil;
                            carte.dataset.seuilAvertissement = String(seuil);
                            statut.textContent = "Bornes et seuil enregistrés.";
                            actualiserVisuelJauge(
                                carte, variable.derniere_valeur, unite,
                                min, max, seuil
                            );
                            legende.textContent = `Seuil orange : ${seuil} % à chaque extrémité`;
                        } catch (erreur) {
                            statut.textContent = erreur.message;
                            statut.classList.add("erreur-reglages");
                        } finally {
                            bouton.disabled = false;
                        }
                    });
                    panneauReglages.appendChild(formulaireReglages);
                    carte.appendChild(panneauReglages);
                }

                if (type === "graphique") {
                    carte.classList.add("affichage-graphique");
                    const etatGraphique = obtenirEtatGraphique(affichage);
                    const zoneGraphique = document.createElement("div");
                    zoneGraphique.className = "zone-svg-graphique";
                    const legende = document.createElement("small");
                    legende.className = "legende-graphique";
                    legende.hidden = true;
                    carte.append(zoneGraphique, legende);

                    const panneauReglages = document.createElement("details");
                    panneauReglages.className = "reglages-carte";
                    const boutonReglages = document.createElement("summary");
                    boutonReglages.className = "bouton-reglages-carte";
                    boutonReglages.textContent = "Réglages";
                    panneauReglages.appendChild(boutonReglages);

                    const formulaireReglages = document.createElement("form");
                    formulaireReglages.className = "form-reglages-carte";
                    formulaireReglages.innerHTML = `
                        <label>Période du graphique (minutes)
                            <input name="duree" type="number" min="1" max="525600" step="1" required>
                        </label>
                        <label>Échelle verticale
                            <select name="mode">
                                <option value="auto">Automatique</option>
                                <option value="manuel">Manuelle</option>
                            </select>
                        </label>
                        <label>Minimum Y <input name="min" type="number" step="any"></label>
                        <label>Maximum Y <input name="max" type="number" step="any"></label>
                        <div class="actions-reglages-carte">
                            <button type="submit">Appliquer</button>
                            <button type="button" class="bouton-secondaire" data-auto>Rétablir l’échelle automatique</button>
                        </div>
                        <small class="statut-reglages" aria-live="polite"></small>`;
                    const champDuree = formulaireReglages.elements.namedItem("duree");
                    const champMode = formulaireReglages.elements.namedItem("mode");
                    const champMin = formulaireReglages.elements.namedItem("min");
                    const champMax = formulaireReglages.elements.namedItem("max");
                    const statut = formulaireReglages.querySelector(".statut-reglages");

                    champDuree.value = etatGraphique.dureeMinutes;
                    champMode.value = etatGraphique.minY !== null || etatGraphique.maxY !== null
                        ? "manuel"
                        : "auto";
                    champMin.value = etatGraphique.minY ?? "";
                    champMax.value = etatGraphique.maxY ?? "";

                    function actualiserBornes() {
                        const automatique = champMode.value === "auto";
                        champMin.disabled = champMax.disabled = automatique;
                        champMin.required = champMax.required = !automatique;
                    }
                    champMode.addEventListener("change", actualiserBornes);
                    actualiserBornes();

                    async function appliquerEchelle(mode, duree) {
                        const min = mode === "auto" ? null : champMin.valueAsNumber;
                        const max = mode === "auto" ? null : champMax.valueAsNumber;
                        if (mode === "manuel" &&
                            (!Number.isFinite(min) || !Number.isFinite(max) ||
                                min >= max || !Number.isFinite(max - min))) {
                            statut.textContent = "Le minimum doit être inférieur au maximum.";
                            statut.classList.add("erreur-reglages");
                            return;
                        }

                        const controles = [...formulaireReglages.elements];
                        controles.forEach(controle => { controle.disabled = true; });
                        statut.classList.remove("erreur-reglages");
                        statut.textContent = "Enregistrement…";
                        try {
                            await envoyerRequete(`/api/preferences-affichage/${affichage.id}/axe-y`, {
                                method: "PATCH",
                                body: JSON.stringify({ mode, min, max })
                            });

                            const dureeModifiee = duree !== etatGraphique.dureeMinutes;
                            Object.assign(etatGraphique, { dureeMinutes: duree, minY: min, maxY: max });
                            enregistrerEtatGraphique(affichage.id, etatGraphique);
                            champMode.value = mode;
                            champMin.value = min ?? "";
                            champMax.value = max ?? "";
                            statut.textContent = "Réglages enregistrés.";
                            dessinerGraphique(carte, variable, affichage, etatGraphique);
                            if (dureeModifiee || !carte._pointsGraphique) {
                                await chargerGraphique(carte, variable, affichage, etatGraphique);
                            }
                        } catch (erreur) {
                            statut.textContent = erreur.message;
                            statut.classList.add("erreur-reglages");
                        } finally {
                            controles.forEach(controle => { controle.disabled = false; });
                            actualiserBornes();
                        }
                    }

                    formulaireReglages.addEventListener("submit", event => {
                        event.preventDefault();
                        appliquerEchelle(champMode.value, champDuree.valueAsNumber);
                    });

                    formulaireReglages.querySelector("[data-auto]").addEventListener("click", () => {
                        appliquerEchelle("auto", etatGraphique.dureeMinutes);
                    });
                    panneauReglages.appendChild(formulaireReglages);
                    carte.appendChild(panneauReglages);

                    if (await chargerGraphique(carte, variable, affichage, etatGraphique)) {
                        dernierReleveGraphiqueParId.set(Number(affichage.id), JSON.stringify([
                            variable.date_derniere_mesure,
                            variable.derniere_valeur
                        ]));
                    }
                }

                if (type === "valeur" || type === "carte" || type === "etat") {
                    const panneauReglages = document.createElement("details");
                    panneauReglages.className = "reglages-carte";
                    const boutonReglages = document.createElement("summary");
                    boutonReglages.className = "bouton-reglages-carte";
                    boutonReglages.textContent = "Réglages";
                    const explication = document.createElement("small");
                    explication.className = "aide-reglages-carte";
                    explication.textContent = "Cette carte n’a pas d’axe ni de borne à régler.";
                    panneauReglages.append(boutonReglages, explication);
                    carte.appendChild(panneauReglages);
                }

                nouveauContenu.appendChild(carte);
            }

            // Les cartes restent visibles pendant le chargement du nouvel état.
            // Le remplacement est atomique et conserve la position de lecture.
            const positionDefilement = {
                gauche: window.scrollX,
                haut: window.scrollY
            };
            mesuresContainer.replaceChildren(nouveauContenu);
            signatureDernierAffichage = signatureAffichage;
            window.scrollTo({
                left: positionDefilement.gauche,
                top: positionDefilement.haut,
                behavior: "auto"
            });
        } catch (erreur) {
            afficherMessage(
                messageMesures,
                "Impossible de charger les affichages. Vérifiez votre connexion.",
                true
            );

            console.error("Erreur de chargement du tableau de bord :", erreur);
        } finally {
            actualisationMesuresEnCours = false;
        }
    }

    await actualiserMesures();

    // Le backend lit les automates plus fréquemment.
    // Inutile de recharger les graphiques à chaque lecture Modbus.
    setInterval(actualiserMesures, 2000);

}

/* =====================================================
   DÉCONNEXION
===================================================== */

if (boutonDeconnexion) {
    boutonDeconnexion.addEventListener("click", async () => {
        boutonDeconnexion.disabled = true;
        boutonDeconnexion.textContent = "Déconnexion...";

        try {
            await envoyerRequete(`/api/deconnexion`, {
                method: "POST",
                body: JSON.stringify({})
            });
            window.location.assign("../index.html");

        } catch (erreur) {
            alert(`Impossible de se déconnecter : ${erreur.message}`);

            boutonDeconnexion.disabled = false;
            boutonDeconnexion.textContent = "Déconnexion";
        }
    });
}

/* =====================================================
   PAGE PARAMÈTRES DU COMPTE
===================================================== */

const formulaireMotDePasse = document.querySelector(
    "#formulaire-mot-de-passe"
);

if (formulaireMotDePasse) {
    initialiserPageParametres();
}

function initialiserChangementRole(utilisateur) {
    if (!["admin", "operateur"].includes(utilisateur.role)) return;

    const section = document.querySelector("#section-changement-compte");
    const estAdmin = utilisateur.role === "admin";
    const formulaire = document.querySelector(estAdmin ? "#formulaire-compte-operateur" : "#formulaire-compte-admin");
    const message = document.querySelector("#message-changement-compte");
    const bouton = formulaire.querySelector("button");
    section.hidden = false;
    formulaire.hidden = false;

    formulaire.addEventListener("submit", async event => {
        event.preventDefault();
        if (estAdmin && !window.confirm("Passer ton compte en opérateur ? Il perdra les droits administrateur.")) return;

        bouton.disabled = true;
        const donnees = { role: estAdmin ? "operateur" : "admin" };
        if (!estAdmin) {
            donnees.secretAdmin = document.querySelector("#code-creation-admin").value;
        }
        try {
            await envoyerRequete("/api/session/role", {
                method: "PATCH",
                body: JSON.stringify(donnees)
            });
            window.location.reload();
        } catch (erreur) {
            afficherMessage(message, erreur.message, true);
        } finally {
            bouton.disabled = false;
        }
    });
}

async function initialiserPageParametres() {
    const message = document.querySelector("#message-mot-de-passe");

    try {
        const session = await envoyerRequete("/api/session");
        const utilisateur = session.utilisateur;

        const roles = {
            admin: "Administrateur",
            operateur: "Opérateur",
            utilisateur: "Utilisateur"
        };

        // Informations dans l'en-tête
        if (nomUtilisateur) {
            nomUtilisateur.textContent = utilisateur.identifiant;
        }

        if (roleUtilisateur) {
            roleUtilisateur.textContent =
                roles[utilisateur.role] || utilisateur.role;
        }

        // Informations dans la section Mon compte
        document.querySelector("#parametres-identifiant").textContent =
            utilisateur.identifiant;

        document.querySelector("#parametres-role").textContent =
            roles[utilisateur.role] || utilisateur.role;

        initialiserChangementRole(utilisateur);

    } catch (erreur) {
        console.error(
            "Erreur lors du chargement des paramètres :",
            erreur
        );

        if (message) {
            message.textContent =
                "Impossible de charger les informations du compte.";
        }

        if (Number(erreur.status) === 401) {
            window.location.href = "../index.html";
            return;
        }

        return;
    }

    // Gestion du changement de mot de passe
    formulaireMotDePasse.addEventListener("submit", async (event) => {
        event.preventDefault();

        const ancienMotDePasse = document.querySelector(
            "#ancien-mot-de-passe"
        ).value;

        const nouveauMotDePasse = document.querySelector(
            "#nouveau-mot-de-passe"
        ).value;

        const confirmationMotDePasse = document.querySelector(
            "#confirmation-mot-de-passe"
        ).value;

        const bouton = document.querySelector(
            "#bouton-modifier-mot-de-passe"
        );

        if (nouveauMotDePasse.length < 8) {
            afficherMessage(
                message,
                "Le nouveau mot de passe doit contenir au moins 8 caractères.",
                true
            );
            return;
        }

        if (new TextEncoder().encode(nouveauMotDePasse).length > 72) {
            afficherMessage(
                message,
                "Le nouveau mot de passe ne doit pas dépasser 72 octets.",
                true
            );
            return;
        }

        if (nouveauMotDePasse !== confirmationMotDePasse) {
            afficherMessage(
                message,
                "Les deux nouveaux mots de passe ne correspondent pas.",
                true
            );
            return;
        }

        bouton.disabled = true;
        bouton.textContent = "Modification en cours...";

        try {
            const resultat = await envoyerRequete(
                "/api/mot-de-passe",
                {
                    method: "PUT",
                    body: JSON.stringify({
                        ancienMotDePasse,
                        nouveauMotDePasse
                    })
                }
            );

            afficherMessage(
                message,
                resultat.message ||
                    "Mot de passe modifié avec succès."
            );

            formulaireMotDePasse.reset();

        } catch (erreur) {
            afficherMessage(
                message,
                `Erreur : ${erreur.message}`,
                true
            );

        } finally {
            bouton.disabled = false;
            bouton.textContent = "Modifier mon mot de passe";
        }
    });
}


/* =====================================================
   PAGE PERSONNALISATION : AFFICHAGES INDÉPENDANTS
===================================================== */

const formulaireAffichage = document.querySelector("#form-affichage");

if (formulaireAffichage) {
    initialiserPersonnalisation();
}

async function initialiserPersonnalisation() {
    const champId = document.querySelector("#affichage-id");
    const champTitre = document.querySelector("#affichage-titre");
    const champVariable = document.querySelector("#affichage-variable");
    const champType = document.querySelector("#affichage-type");
    const champTaille = document.querySelector("#affichage-taille");
    const blocReglagesJauge = document.querySelector("#reglages-jauge");
    const champBorneMin = document.querySelector("#affichage-borne-min");
    const champBorneMax = document.querySelector("#affichage-borne-max");
    const champSeuilJauge = document.querySelector("#affichage-seuil-jauge");
    const champOrdre = document.querySelector("#affichage-ordre");
    const champVisible = document.querySelector("#affichage-visible");

    const titreFormulaire = document.querySelector("#titre-formulaire-affichage");
    const boutonSauvegarder = document.querySelector("#bouton-sauvegarder-affichage");
    const boutonAnnuler = document.querySelector("#bouton-annuler-modification");
    const messageFormulaire = document.querySelector("#message-affichage");
    const messageListe = document.querySelector("#message-liste-affichages");
    const liste = document.querySelector("#liste-affichages");

    let affichages = [];
    let reglagesJauges = [];
    let taillesAffichages = [];

    function actualiserChampsJauge() {
        const jaugeSelectionnee = champType.value === "jauge";
        blocReglagesJauge.hidden = !jaugeSelectionnee;
        // Force aussi le style effectif : une règle de mise en page ne doit
        // jamais faire réapparaître le bloc lorsque son type n'est pas Jauge.
        blocReglagesJauge.style.display = jaugeSelectionnee ? "grid" : "none";
        blocReglagesJauge.setAttribute(
            "aria-hidden",
            String(!jaugeSelectionnee)
        );
        champBorneMin.required = jaugeSelectionnee;
        champBorneMax.required = jaugeSelectionnee;
        champSeuilJauge.required = jaugeSelectionnee;
    }

    champType.addEventListener("change", actualiserChampsJauge);
    champType.addEventListener("input", actualiserChampsJauge);
    actualiserChampsJauge();

    try {
        const session = await envoyerRequete("/api/session");
        const utilisateur = session.utilisateur;

        document.querySelector("#nom-utilisateur").textContent =
            utilisateur.identifiant;

        const roles = {
            admin: "Administrateur",
            operateur: "Opérateur",
            utilisateur: "Utilisateur"
        };

        document.querySelector("#role-utilisateur").textContent =
            roles[utilisateur.role] || utilisateur.role;

        const variables = (await envoyerRequete("/api/variables")).filter(variable => !variable.archivee);

        const optionEtat = champType.querySelector('option[value="etat"]');
        function actualiserOptionEtat() {
            const variable = variables.find(item => String(item.id) === champVariable.value);
            optionEtat.disabled = variable?.type_donnee !== "boolean";
            if (optionEtat.disabled && champType.value === "etat") {
                champType.value = "carte";
            }
        }
        champVariable.addEventListener("change", actualiserOptionEtat);
        actualiserOptionEtat();

        champVariable.replaceChildren();

        if (variables.length === 0) {
            champVariable.add(new Option("Aucune variable disponible", ""));
            champVariable.disabled = true;
            boutonSauvegarder.disabled = true;

            afficherMessage(
                messageFormulaire,
                "Configure d'abord un automate et une variable dans Paramètres.",
                true
            );
        } else {
            champVariable.add(new Option("Choisir une variable", ""));

            variables.forEach(variable => {
                const option = new Option(
                    `${variable.nom} — registre ${variable.adresse_registre}`,
                    String(variable.id)
                );

                champVariable.add(option);
            });
        }

        function prochainOrdre() {
            return affichages.reduce((maximum, affichage) => Math.max(maximum, affichage.ordre_affichage), 0) + 1;
        }

        async function chargerAffichages() {
            try {
                [affichages, reglagesJauges, taillesAffichages] = await Promise.all([
                    envoyerRequete("/api/preferences-affichage"),
                    envoyerRequete("/api/jauges"),
                    envoyerRequete("/api/tailles-affichage")
                ]);

                if (!champId.value) champOrdre.value = String(prochainOrdre());
                liste.replaceChildren();

                if (affichages.length === 0) {
                    afficherMessage(
                        messageListe,
                        "Aucun affichage pour le moment. Crée ton premier affichage ci-dessus."
                    );
                    return;
                }

                afficherMessage(
                    messageListe,
                    `${affichages.length} affichage(s) configuré(s).`
                );

                affichages.forEach(affichage => {
                    const carte = document.createElement("article");
                    carte.className = "ligne-preference";

                    const infos = document.createElement("div");
                    infos.className = "infos-variable";

                    const titre = document.createElement("strong");
                    titre.textContent =
                        affichage.titre ||
                        affichage.nom_variable;

                    const tailleEnregistree = taillesAffichages.find(
                        taille => Number(taille.preference_id) === Number(affichage.id)
                    )?.taille;
                    const optionTaille = [...champTaille.options].find(option => option.value === tailleEnregistree);
                    const tailleAffichage = optionTaille?.value ?? "plein";
                    const libelleTaille = optionTaille?.textContent ?? "Pleine largeur";

                    const details = document.createElement("small");
                    details.textContent =
                        `Variable : ${affichage.nom_variable} · ` +
                        `Type : ${affichage.type_affichage === "etat" ? "État booléen" : affichage.type_affichage} · ` +
                        `Taille : ${libelleTaille} · ` +
                        `Ordre : ${affichage.ordre_affichage} · ` +
                        (affichage.visible ? "Visible" : "Masqué");

                    infos.append(titre, details);

                    const actions = document.createElement("div");
                    actions.className = "actions-parametres";

                    const boutonModifier = document.createElement("button");
                    boutonModifier.type = "button";
                    boutonModifier.className = "bouton-secondaire";
                    boutonModifier.textContent = "Modifier";

                    boutonModifier.addEventListener("click", () => {
                        champId.value = affichage.id;
                        champTitre.value = affichage.titre || "";
                        champVariable.value = String(affichage.variable_id);
                        champType.value = affichage.type_affichage;
                        actualiserOptionEtat();
                        champTaille.value = tailleAffichage;
                        const reglageJauge = reglagesJauges.find(
                            reglage => Number(reglage.preference_id) === Number(affichage.id)
                        );
                        champBorneMin.value = reglageJauge?.borne_min ?? "";
                        champBorneMax.value = reglageJauge?.borne_max ?? "";
                        champSeuilJauge.value =
                            reglageJauge?.seuil_avertissement_pct ?? 15;
                        champOrdre.value = affichage.ordre_affichage;
                        champVisible.checked = Boolean(affichage.visible);
                        actualiserChampsJauge();

                        titreFormulaire.textContent = "Modifier un affichage";
                        boutonSauvegarder.textContent = "Enregistrer les modifications";
                        boutonAnnuler.hidden = false;

                        afficherMessage(messageFormulaire, "");
                        formulaireAffichage.scrollIntoView({
                            behavior: "smooth",
                            block: "start"
                        });
                    });

                    const boutonSupprimer = document.createElement("button");
                    boutonSupprimer.type = "button";
                    boutonSupprimer.className = "bouton-secondaire";
                    boutonSupprimer.textContent = "Supprimer";

                    boutonSupprimer.addEventListener("click", async () => {
                        if (!confirm(
                            `Supprimer l'affichage « ${
                                affichage.titre || affichage.nom_variable
                            } » ? Les mesures historiques seront conservées.`
                        )) {
                            return;
                        }

                        boutonSupprimer.disabled = true;

                        try {
                            await envoyerRequete(
                                `/api/preferences-affichage/${affichage.id}`,
                                { method: "DELETE" }
                            );

                            if (champId.value === String(affichage.id)) {
                                reinitialiserFormulaire();
                            }

                            await chargerAffichages();
                        } catch (erreur) {
                            afficherMessage(
                                messageListe,
                                erreur.message,
                                true
                            );
                            boutonSupprimer.disabled = false;
                        }
                    });

                    actions.append(boutonModifier, boutonSupprimer);
                    carte.append(infos, actions);
                    liste.appendChild(carte);
                });
            } catch (erreur) {
                afficherMessage(
                    messageListe,
                    `Impossible de charger les affichages : ${erreur.message}`,
                    true
                );
            }
        }

        function reinitialiserFormulaire() {
            formulaireAffichage.reset();
            actualiserOptionEtat();
            champId.value = "";
            champTaille.value = "plein";
            champBorneMin.value = "";
            champBorneMax.value = "";
            champSeuilJauge.value = "15";
            champOrdre.value = String(prochainOrdre());
            champVisible.checked = true;

            titreFormulaire.textContent = "Nouvel affichage";
            boutonSauvegarder.textContent = "Créer l'affichage";
            boutonAnnuler.hidden = true;
            actualiserChampsJauge();

            afficherMessage(messageFormulaire, "");
        }

        boutonAnnuler.addEventListener("click", reinitialiserFormulaire);

        formulaireAffichage.addEventListener("submit", async event => {
            event.preventDefault();

            const variableId = Number(champVariable.value);
            const ordre = Number(champOrdre.value);

            if (!variableId) {
                afficherMessage(
                    messageFormulaire,
                    "Choisis une variable.",
                    true
                );
                return;
            }

            if (!Number.isInteger(ordre) || ordre < 0 || ordre > 2147483647) {
                afficherMessage(messageFormulaire, "Saisis un numéro d’ordre entier et positif ou nul.", true);
                return;
            }

            if (affichages.some(affichage =>
                Number(affichage.ordre_affichage) === ordre && String(affichage.id) !== champId.value)) {
                afficherMessage(
                    messageFormulaire,
                    `L’ordre ${ordre} est déjà utilisé. Choisis une autre position, par exemple ${prochainOrdre()}.`,
                    true
                );
                return;
            }

            let reglageJauge = null;
            if (champType.value === "jauge") {
                const borneMin = Number(champBorneMin.value);
                const borneMax = Number(champBorneMax.value);
                const seuil = Number(champSeuilJauge.value);
                if (
                    champBorneMin.value.trim() === "" ||
                    champBorneMax.value.trim() === "" ||
                    !Number.isFinite(borneMin) ||
                    !Number.isFinite(borneMax) ||
                    borneMin >= borneMax ||
                    !Number.isInteger(seuil) || seuil < 1 || seuil > 49
                ) {
                    afficherMessage(
                        messageFormulaire,
                        "Pour une jauge, la borne minimale doit être inférieure à la borne maximale et le seuil compris entre 1 et 49 %.",
                        true
                    );
                    return;
                }
                reglageJauge = {
                    borne_min: borneMin,
                    borne_max: borneMax,
                    seuil_avertissement_pct: seuil
                };
            }

            const donnees = {
                variable_id: variableId,
                titre: champTitre.value.trim() || null,
                type_affichage: champType.value,
                ordre_affichage: ordre,
                visible: champVisible.checked
            };

            const id = champId.value;
            const url = id
                ? `/api/preferences-affichage/${id}`
                : "/api/preferences-affichage";

            boutonSauvegarder.disabled = true;
            afficherMessage(messageFormulaire, "Enregistrement en cours...");

            try {
                const resultat = await envoyerRequete(url, {
                    method: id ? "PUT" : "POST",
                    body: JSON.stringify(donnees)
                });

                const preferenceId = id || resultat.id;
                await envoyerRequete(`/api/tailles-affichage/${preferenceId}`, {
                    method: "PUT",
                    body: JSON.stringify({ taille: champTaille.value })
                });

                if (reglageJauge) {
                    await envoyerRequete(`/api/jauges/${preferenceId}`, {
                        method: "PUT",
                        body: JSON.stringify(reglageJauge)
                    });
                }

                afficherMessage(
                    messageFormulaire,
                    resultat.message || "Affichage enregistré."
                );

                reinitialiserFormulaire();
                await chargerAffichages();
            } catch (erreur) {
                afficherMessage(
                    messageFormulaire,
                    `Erreur : ${erreur.message}`,
                    true
                );
            } finally {
                boutonSauvegarder.disabled = false;
            }
        });

        await chargerAffichages();

    } catch (erreur) {
        afficherMessage(
            messageFormulaire,
            `Impossible de charger la page : ${erreur.message}`,
            true
        );

        if (Number(erreur.status) === 401) {
            window.location.href = "../index.html";
            return;
        }
    }
}


/* =====================================================
   PAGE HISTORIQUE DES MESURES
===================================================== */

const selectHistoriqueVariable = document.querySelector(
    "#historique-variable"
);

if (selectHistoriqueVariable) {
    initialiserHistorique();
}

async function initialiserHistorique() {
    const selectVariable = document.querySelector(
        "#historique-variable"
    );

    const selectPeriode = document.querySelector(
        "#historique-periode"
    );

    const dateDebutHistorique = document.querySelector(
        "#historique-date-debut"
    );

    const dateFinHistorique = document.querySelector(
        "#historique-date-fin"
    );

    const boutonRechercher = document.querySelector(
        "#bouton-rechercher-historique"
    );

    const boutonExporter = document.querySelector(
        "#bouton-exporter-csv"
    );

    const tableau = document.querySelector(
        "#tableau-mesures-historique"
    );

    const message = document.querySelector(
        "#message-historique"
    );

    const nombreMesures = document.querySelector(
        "#nombre-mesures-historique"
    );

    const nomUtilisateurHistorique = document.querySelector(
        "#nom-utilisateur"
    );

    const roleUtilisateurHistorique = document.querySelector(
        "#role-utilisateur"
    );

    const pagination = document.querySelector("#pagination-historique");
    const precedente = document.querySelector("#historique-precedente");
    const suivante = document.querySelector("#historique-suivante");
    const indicateurPage = document.querySelector("#historique-page");
    let selection = null;
    let resultat = null;
    let variables = [];

    // Vérification de la session utilisateur.
    try {
        const session = await envoyerRequete("/api/session");

        const utilisateur = session.utilisateur;

        nomUtilisateurHistorique.textContent =
            utilisateur.identifiant;

        const roles = {
            admin: "Administrateur",
            operateur: "Opérateur",
            utilisateur: "Utilisateur"
        };

        roleUtilisateurHistorique.textContent =
            roles[utilisateur.role] || utilisateur.role;

    } catch (erreur) {
        console.error("Erreur de session :", erreur);
        window.location.replace("../index.html");
        return;
    }

    // Récupération des variables disponibles.
    try {
        variables = await envoyerRequete("/api/variables");

        selectVariable.replaceChildren();

        if (variables.length === 0) {
            selectVariable.add(
                new Option("Aucune variable disponible", "")
            );

            selectVariable.disabled = true;
            boutonRechercher.disabled = true;

            afficherMessage(
                message,
                "Aucune variable disponible dans le système.",
                true
            );

            return;
        }

        selectVariable.add(
            new Option("Choisir une variable", "")
        );

        variables.forEach(variable => {
            const option = new Option(
                `${variable.nom} (${variable.unite || "sans unité"})`,
                String(variable.id)
            );

            selectVariable.add(option);
        });

        afficherMessage(
            message,
            "Sélectionnez une variable et une période."
        );

    } catch (erreur) {
        afficherMessage(
            message,
            `Impossible de récupérer les variables : ${erreur.message}`,
            true
        );

        return;
    }

    // Recherche des mesures historiques.
    async function rechercherHistorique() {
        const variableId = Number(selectVariable.value);
        const periodeSelectionnee = selectPeriode.value;
        const toutes = periodeSelectionnee === "all";
        const periode = Number(periodeSelectionnee);
        const debutSaisi = dateDebutHistorique.value;
        const finSaisie = dateFinHistorique.value;
        const plagePersonnalisee = Boolean(debutSaisi || finSaisie);

        if (!variableId) {
            afficherMessage(
                message,
                "Veuillez sélectionner une variable.",
                true
            );
            return;
        }

        if (plagePersonnalisee) {
            const debut = new Date(debutSaisi);
            const fin = new Date(finSaisie);
            if (
                !debutSaisi ||
                !finSaisie ||
                !Number.isFinite(debut.getTime()) ||
                !Number.isFinite(fin.getTime()) ||
                debut > fin
            ) {
                afficherMessage(
                    message,
                    "Saisissez une date de début et une date de fin valides.",
                    true
                );
                return;
            }
        } else if (
            !toutes &&
            (!Number.isInteger(periode) || periode < 1)
        ) {
            afficherMessage(
                message,
                "La période sélectionnée est invalide.",
                true
            );
            return;
        }

        const parametres = new URLSearchParams();
        let nomPlage;
        if (plagePersonnalisee) {
            const finIncluse = new Date(finSaisie);
            finIncluse.setSeconds(59, 999);
            parametres.set("date_debut", new Date(debutSaisi).toISOString());
            parametres.set("date_fin", finIncluse.toISOString());
            nomPlage = `${debutSaisi}_${finSaisie}`;
        } else if (toutes) {
            parametres.set("toutes", "1");
            nomPlage = "complet";
        } else {
            const maintenant = Date.now();
            parametres.set("date_debut", new Date(maintenant - periode * 60000).toISOString());
            parametres.set("date_fin", new Date(maintenant).toISOString());
            nomPlage = `${periode}min`;
        }

        const variable = variables.find(element => Number(element.id) === variableId);
        await chargerPage({ variable, parametres, nomPlage }, 1);
    }

    function actualiserPagination(enChargement) {
        pagination.hidden = !resultat || resultat.nombrePages <= 1;
        precedente.disabled = enChargement || !resultat || resultat.page <= 1;
        suivante.disabled = enChargement || !resultat || resultat.page >= resultat.nombrePages;
        boutonExporter.disabled = enChargement || !resultat?.total;
        indicateurPage.textContent = resultat?.nombrePages
            ? `Page ${resultat.page} sur ${resultat.nombrePages}`
            : "";
    }

    function dessinerMesures(mesures, variable) {
        const fragment = document.createDocumentFragment();
        for (const mesure of mesures) {
            const ligne = document.createElement("tr");
            const date = document.createElement("td");
            const valeur = document.createElement("td");
            date.textContent = new Date(mesure.date_mesure).toLocaleString("fr-FR");
            const nombre = Number(mesure.valeur).toLocaleString("fr-FR", { maximumFractionDigits: 4 });
            valeur.textContent = variable.unite ? `${nombre} ${variable.unite}` : nombre;
            ligne.append(date, valeur);
            fragment.appendChild(ligne);
        }
        if (mesures.length === 0) {
            const ligne = document.createElement("tr");
            const cellule = document.createElement("td");
            cellule.colSpan = 2;
            cellule.textContent = "Aucune mesure trouvée pour cette période.";
            ligne.appendChild(cellule);
            fragment.appendChild(ligne);
        }
        tableau.replaceChildren(fragment);
    }

    async function chargerPage(recherche, page) {
        boutonRechercher.disabled = true;
        actualiserPagination(true);
        afficherMessage(message, "Récupération des mesures en cours…");

        try {
            const parametres = new URLSearchParams(recherche.parametres);
            parametres.set("page", String(page));
            const url = `/api/historique/variables/${recherche.variable.id}/mesures?${parametres}`;
            const donnees = await envoyerRequete(url);
            recherche.parametres.set("avant_id", donnees.avantId);
            selection = recherche;
            resultat = donnees;
            nombreMesures.textContent = `${donnees.total.toLocaleString("fr-FR")} mesure(s) au total.`;
            dessinerMesures(donnees.mesures, recherche.variable);
            afficherMessage(message, donnees.total
                ? "Historique récupéré avec succès."
                : "Recherche terminée. Aucune mesure disponible.");
        } catch (erreur) {
            afficherMessage(message, `Impossible de récupérer l’historique : ${erreur.message}`, true);
        } finally {
            boutonRechercher.disabled = false;
            actualiserPagination(false);
        }
    }

    boutonRechercher.addEventListener("click", rechercherHistorique);
    precedente.addEventListener("click", () => chargerPage(selection, resultat.page - 1));
    suivante.addEventListener("click", () => chargerPage(selection, resultat.page + 1));

    // Exporter la sélection entière, indépendamment de la page affichée.
    boutonExporter.addEventListener("click", async () => {
        if (!selection || !resultat?.total) return;

        const { variable: variableActuelle, parametres, nomPlage: plageSelectionnee } = selection;
        const requete = new URLSearchParams(parametres);
        requete.set("export_csv", "1");
        boutonRechercher.disabled = true;
        actualiserPagination(true);
        afficherMessage(message, "Préparation de l’export CSV…");
        let mesuresActuelles;
        try {
            mesuresActuelles = await envoyerRequete(
                `/api/historique/variables/${variableActuelle.id}/mesures?${requete}`
            );
        } catch (erreur) {
            afficherMessage(message, `Impossible d’exporter les mesures : ${erreur.message}`, true);
            return;
        } finally {
            boutonRechercher.disabled = false;
            actualiserPagination(false);
        }

        function echapperCSV(valeur) {
            const texte = String(valeur ?? "");
            return `"${texte.replace(/"/g, '""')}"`;
        }

        const lignesCSV = [
            [
                "Variable",
                "Date et heure",
                "Valeur",
                "Unité"
            ],
            ...mesuresActuelles.map(mesure => [
                variableActuelle.nom,
                new Date(mesure.date_mesure).toLocaleString("fr-FR"),
                Number(mesure.valeur).toLocaleString("fr-FR", {
                    maximumFractionDigits: 4
                }),
                variableActuelle.unite || ""
            ])
        ];

        const contenuCSV = "\uFEFF" +
            lignesCSV
                .map(ligne => ligne.map(echapperCSV).join(";"))
                .join("\r\n");

        const fichier = new Blob(
            [contenuCSV],
            {
                type: "text/csv;charset=utf-8;"
            }
        );

        const url = URL.createObjectURL(fichier);

        const lien = document.createElement("a");
        lien.href = url;

        const nomVariable = variableActuelle.nom
            .normalize("NFD")
            .replace(/[\u0300-\u036f]/g, "")
            .replace(/[^a-zA-Z0-9_-]/g, "_");

        const nomPlage = (plageSelectionnee || "selection")
            .replace(/[^a-zA-Z0-9_-]/g, "_");
        lien.download = `historique_${nomVariable}_${nomPlage}.csv`;

        document.body.appendChild(lien);
        lien.click();
        lien.remove();

        URL.revokeObjectURL(url);

        afficherMessage(
            message,
            "Export CSV effectué avec succès."
        );
    });
}


/* =====================================================
   PAGE GESTION DES UTILISATEURS
===================================================== */

const listeUtilisateurs = document.querySelector("#liste-utilisateurs");

if (listeUtilisateurs) {
    initialiserGestionUtilisateurs();
}

async function initialiserGestionUtilisateurs() {
    const message = document.querySelector("#message-utilisateurs");

    const roles = {
        admin: "Administrateur",
        operateur: "Opérateur",
        utilisateur: "Utilisateur"
    };

    try {
        const session = await envoyerRequete("/api/session");
        const utilisateurConnecte = session.utilisateur;

        document.querySelector("#nom-utilisateur").textContent =
            utilisateurConnecte.identifiant;

        document.querySelector("#role-utilisateur").textContent =
            roles[utilisateurConnecte.role] || utilisateurConnecte.role;

        if (utilisateurConnecte.role !== "admin") {
            throw new Error("Accès réservé aux administrateurs.");
        }

        async function chargerUtilisateurs() {
            const utilisateurs = await envoyerRequete("/api/utilisateurs");

            listeUtilisateurs.replaceChildren();

            afficherMessage(
                message,
                `${utilisateurs.length} compte(s) enregistré(s).`
            );

            utilisateurs.forEach(utilisateur => {
                const ligne = document.createElement("article");
                ligne.className = "ligne-preference";

                const infos = document.createElement("div");
                infos.className = "infos-variable";

                const identifiant = document.createElement("strong");
                identifiant.textContent = utilisateur.identifiant;

                const details = document.createElement("small");
                details.textContent =
                    `ID : ${utilisateur.id} · ` +
                    `Rôle : ${roles[utilisateur.role]} · ` +
                    `Statut : ${utilisateur.actif ? "Actif" : "Inactif"}`;

                infos.append(identifiant, details);

                // Zone des commandes
                const actions = document.createElement("div");
                actions.className = "actions-parametres";

                // Bouton de modification
                const boutonModifier = document.createElement("button");
                boutonModifier.type = "button";
                boutonModifier.className = "bouton-secondaire";
                boutonModifier.textContent = "Modifier";

                boutonModifier.addEventListener("click", async () => {
                    const nouvelIdentifiant = prompt(
                        "Nouvel identifiant :",
                        utilisateur.identifiant
                    );

                    if (nouvelIdentifiant === null) return;

                    const nouveauRole = prompt(
                        "Nouveau rôle : admin, operateur ou utilisateur",
                        utilisateur.role
                    );

                    if (nouveauRole === null) return;

                    const nouveauStatut = confirm(
                        "Voulez-vous que ce compte soit actif ?\n\n" +
                        "OK = Actif\nAnnuler = Inactif"
                    );

                    const identifiant = nouvelIdentifiant.trim();
                    const role = nouveauRole.trim().toLowerCase();

                    if (!identifiant || !roles[role]) {
                        alert("Identifiant ou rôle invalide.");
                        return;
                    }

                    boutonModifier.disabled = true;

                    try {
                        await envoyerRequete(
                            `/api/utilisateurs/${utilisateur.id}`,
                            {
                                method: "PUT",
                                body: JSON.stringify({
                                    identifiant,
                                    role,
                                    actif: nouveauStatut
                                })
                            }
                        );

                        afficherMessage(
                            message,
                            "Utilisateur modifié avec succès."
                        );

                        await chargerUtilisateurs();

                    } catch (erreur) {
                        alert(`Erreur : ${erreur.message}`);
                        boutonModifier.disabled = false;
                    }
                });

                // Bouton de suppression
                const boutonSupprimer = document.createElement("button");
                boutonSupprimer.type = "button";
                boutonSupprimer.className = "bouton-secondaire";
                boutonSupprimer.textContent = "Supprimer";

                boutonSupprimer.addEventListener("click", async () => {
                    if (!confirm(
                        `Voulez-vous vraiment supprimer le compte ${utilisateur.identifiant} ?`
                    )) {
                        return;
                    }

                    boutonSupprimer.disabled = true;

                    try {
                        await envoyerRequete(
                            `/api/utilisateurs/${utilisateur.id}`,
                            { method: "DELETE" }
                        );

                        afficherMessage(
                            message,
                            "Utilisateur supprimé avec succès."
                        );

                        await chargerUtilisateurs();

                    } catch (erreur) {
                        alert(`Erreur : ${erreur.message}`);
                        boutonSupprimer.disabled = false;
                    }
                });

                actions.append(boutonModifier, boutonSupprimer);
                ligne.append(infos, actions);
                listeUtilisateurs.appendChild(ligne);
            });
        }

        await chargerUtilisateurs();

    } catch (erreur) {
        afficherMessage(message, erreur.message, true);

        if (Number(erreur.status) === 401) {
            window.location.href = "../index.html";
            return;
        }
    }
}


/* =====================================================
   CONFIGURATION DES AUTOMATES ET VARIABLES
===================================================== */

const formulaireAutomate = document.querySelector("#form-automate");

if (formulaireAutomate) {
    initialiserConfigurationIndustrielle();
}

async function initialiserConfigurationIndustrielle() {
    const formulaireVariable = document.querySelector("#form-variable");
    const selectAutomate = document.querySelector("#variable-automate");
    const messageAutomate = document.querySelector("#message-automate");
    const messageVariable = document.querySelector("#message-variable");
    const messageListe = document.querySelector("#message-configurations");
    const liste = document.querySelector("#liste-configurations");
    const dialogSuppression = document.querySelector("#dialog-suppression-variable");
    const nomSuppression = document.querySelector("#nom-suppression-variable");

    function demanderSuppression(variable) {
        nomSuppression.textContent = variable.nom;
        dialogSuppression.returnValue = "annuler";
        return new Promise(resolve => {
            dialogSuppression.addEventListener("close", () => resolve(dialogSuppression.returnValue), { once: true });
            dialogSuppression.showModal();
        });
    }

    try {
        const session = await envoyerRequete("/api/session");
        const utilisateur = session.utilisateur;

        document.querySelector("#nom-utilisateur").textContent =
            utilisateur.identifiant;

        const nomsRoles = {
            admin: "Administrateur",
            operateur: "Opérateur",
            utilisateur: "Utilisateur"
        };
        document.querySelector("#role-utilisateur").textContent =
            nomsRoles[utilisateur.role] || utilisateur.role;

        const estAdmin = utilisateur.role === "admin";
        formulaireAutomate.closest("section").hidden = !estAdmin;
        formulaireVariable.closest("section").hidden = !estAdmin;

        const titreFormulaireVariable = document.querySelector("#titre-form-variable");
        const boutonSauverVariable = document.querySelector("#bouton-sauver-variable");
        const boutonAnnulerVariable = document.querySelector("#annuler-modification-variable");
        const titreFormulaireAutomate = document.querySelector("#titre-form-automate");
        const boutonSauverAutomate = document.querySelector("#bouton-sauver-automate");
        const boutonAnnulerAutomate = document.querySelector("#annuler-modification-automate");

        function terminerModificationAutomate() {
            delete formulaireAutomate.dataset.automateId;
            formulaireAutomate.reset();
            titreFormulaireAutomate.textContent = "Ajouter un automate";
            boutonSauverAutomate.textContent = "Ajouter l’automate";
            boutonAnnulerAutomate.hidden = true;
            afficherMessage(messageAutomate, "");
        }

        function terminerModificationVariable() {
            delete formulaireVariable.dataset.variableId;
            formulaireVariable.reset();
            titreFormulaireVariable.textContent = "Ajouter une variable";
            boutonSauverVariable.textContent = "Ajouter la variable";
            boutonAnnulerVariable.hidden = true;
            afficherMessage(messageVariable, "");
        }

        async function chargerConfigurations() {
            const automates = await envoyerRequete("/api/automates");
            if (estAdmin) {
                const selectionAvantActualisation = selectAutomate.value;

                selectAutomate.replaceChildren();
                if (automates.length === 0) {
                    selectAutomate.add(new Option("Ajoutez d’abord un automate", ""));
                    formulaireVariable.querySelector('button[type="submit"]').disabled = true;
                } else {
                    automates.forEach(automate => {
                        selectAutomate.add(new Option(
                            `${automate.nom} — ${automate.adresse_ip}`,
                            String(automate.id)
                        ));
                    });
                    if (automates.some(a => String(a.id) === selectionAvantActualisation)) {
                        selectAutomate.value = selectionAvantActualisation;
                    }
                    formulaireVariable.querySelector('button[type="submit"]').disabled = false;
                }
            }

            liste.replaceChildren();
            for (const automate of automates) {
                const bloc = document.createElement("article");
                bloc.className = "ligne-preference";
                const titre = document.createElement("strong");
                titre.textContent = `${automate.nom} (${automate.adresse_ip}:${automate.port_modbus})`;
                const details = document.createElement("small");
                details.textContent = `Identifiant Modbus ${automate.unite_id} · ${automate.actif ? "Actif" : "Inactif"}`;
                bloc.append(titre, details);

                if (estAdmin) {
                    const boutonModifierAutomate = document.createElement("button");
                    boutonModifierAutomate.type = "button";
                    boutonModifierAutomate.className = "bouton-secondaire";
                    boutonModifierAutomate.textContent = "Modifier l’automate";
                    boutonModifierAutomate.addEventListener("click", () => {
                        document.querySelector("#automate-nom").value = automate.nom;
                        document.querySelector("#automate-ip").value = automate.adresse_ip;
                        document.querySelector("#automate-port").value = automate.port_modbus;
                        document.querySelector("#automate-unite").value = automate.unite_id;
                        document.querySelector("#automate-actif").checked = Boolean(automate.actif);
                        formulaireAutomate.dataset.automateId = String(automate.id);
                        titreFormulaireAutomate.textContent = `Modifier : ${automate.nom}`;
                        boutonSauverAutomate.textContent = "Enregistrer les modifications";
                        boutonAnnulerAutomate.hidden = false;
                        formulaireAutomate.scrollIntoView({ behavior: "smooth", block: "center" });
                    });
                    bloc.appendChild(boutonModifierAutomate);
                }

                const variables = await envoyerRequete(
                    `/api/automates/${automate.id}/variables`
                );
                for (const variable of variables) {
                    const ligne = document.createElement("small");
                    ligne.textContent =
                        `${variable.nom} · ${variable.type_registre} ${variable.adresse_registre} · ` +
                        `${variable.type_donnee} · ${variable.intervalle_ms} ms · ` +
                        `${variable.unite || "sans unité"} · ${variable.actif ? "active" : "inactive"}`;
                    bloc.appendChild(ligne);
                    if (!estAdmin) continue;

                    const boutonModifier = document.createElement("button");
                    boutonModifier.type = "button";
                    boutonModifier.className = "bouton-secondaire";
                    boutonModifier.textContent = "Modifier";
                    boutonModifier.addEventListener("click", () => {
                        selectAutomate.value = String(automate.id);
                        document.querySelector("#variable-nom").value = variable.nom;
                        document.querySelector("#variable-adresse").value = variable.adresse_registre;
                        document.querySelector("#variable-type-registre").value = variable.type_registre;
                        document.querySelector("#variable-type-donnee").value = variable.type_donnee;
                        document.querySelector("#variable-unite").value = variable.unite || "";
                        document.querySelector("#variable-intervalle").value = variable.intervalle_ms;
                        document.querySelector("#variable-grandeur").value = variable.grandeur;
                        document.querySelector("#variable-facteur").value = variable.facteur_conversion;
                        document.querySelector("#variable-offset").value = variable.offset_conversion;
                        document.querySelector("#variable-actif").checked = Boolean(variable.actif);
                        document.querySelector("#variable-ecriture").checked = Boolean(variable.ecriture_autorisee);
                        formulaireVariable.dataset.variableId = String(variable.id);
                        titreFormulaireVariable.textContent = `Modifier : ${variable.nom}`;
                        boutonSauverVariable.textContent = "Enregistrer les modifications";
                        boutonAnnulerVariable.hidden = false;
                        formulaireVariable.scrollIntoView({ behavior: "smooth", block: "center" });
                    });
                    bloc.appendChild(boutonModifier);

                    const boutonSupprimer = document.createElement("button");
                    boutonSupprimer.type = "button";
                    boutonSupprimer.className = "bouton-secondaire";
                    boutonSupprimer.textContent = "Supprimer";
                    boutonSupprimer.addEventListener("click", async () => {
                        const choix = await demanderSuppression(variable);
                        if (!["garder", "supprimer"].includes(choix)) return;

                        boutonSupprimer.disabled = true;
                        try {
                            const resultat = await envoyerRequete(
                                `/api/automates/${automate.id}/variables/${variable.id}?historique=${choix}`,
                                { method: "DELETE" }
                            );
                            if (formulaireVariable.dataset.variableId === String(variable.id)) {
                                terminerModificationVariable();
                            }
                            await chargerConfigurations();
                            afficherMessage(messageListe, resultat.message);
                        } catch (erreur) {
                            afficherMessage(messageListe, `Erreur : ${erreur.message}`, true);
                            boutonSupprimer.disabled = false;
                        }
                    });
                    bloc.appendChild(boutonSupprimer);

                }
                if (variables.length === 0) {
                    const vide = document.createElement("small");
                    vide.textContent = "Aucune variable configurée.";
                    bloc.appendChild(vide);
                }
                liste.appendChild(bloc);
            }

            const bilan = automates.length
                ? `${automates.length} automate(s) configuré(s).`
                : "Aucun automate configuré.";
            messageListe.textContent = estAdmin
                ? bilan
                : `${bilan} Consultation seule. Passez en administrateur dans Paramètres pour modifier la configuration.`;
        }

        if (!estAdmin) {
            await chargerConfigurations();
            return;
        }

        formulaireAutomate.addEventListener("submit", async event => {
            event.preventDefault();
            const bouton = formulaireAutomate.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                const automateId = formulaireAutomate.dataset.automateId;
                await envoyerRequete(
                    automateId ? `/api/automates/${automateId}` : "/api/automates",
                    {
                    method: automateId ? "PUT" : "POST",
                    body: JSON.stringify({
                        nom: document.querySelector("#automate-nom").value.trim(),
                        adresse_ip: document.querySelector("#automate-ip").value.trim(),
                        port_modbus: Number(document.querySelector("#automate-port").value),
                        unite_id: Number(document.querySelector("#automate-unite").value),
                        actif: document.querySelector("#automate-actif").checked
                    })
                    }
                );
                afficherMessage(
                    messageAutomate,
                    automateId ? "Automate modifié." : "Automate ajouté."
                );
                terminerModificationAutomate();
                await chargerConfigurations();
            } catch (erreur) {
                afficherMessage(messageAutomate, erreur.message, true);
            } finally {
                bouton.disabled = false;
            }
        });

        boutonAnnulerAutomate.addEventListener("click", terminerModificationAutomate);

        formulaireVariable.addEventListener("submit", async event => {
            event.preventDefault();
            const bouton = formulaireVariable.querySelector('button[type="submit"]');
            bouton.disabled = true;
            try {
                const variableId = formulaireVariable.dataset.variableId;
                const automateId = selectAutomate.value;
                const contenu = {
                    nom: document.querySelector("#variable-nom").value.trim(),
                    adresse_registre: Number(document.querySelector("#variable-adresse").value),
                    type_registre: document.querySelector("#variable-type-registre").value,
                    type_donnee: document.querySelector("#variable-type-donnee").value,
                    unite: document.querySelector("#variable-unite").value.trim() || null,
                    actif: document.querySelector("#variable-actif").checked,
                    intervalle_ms: Number(document.querySelector("#variable-intervalle").value),
                    grandeur: document.querySelector("#variable-grandeur").value.trim(),
                    facteur_conversion: Number(document.querySelector("#variable-facteur").value),
                    offset_conversion: Number(document.querySelector("#variable-offset").value),
                    ecriture_autorisee: document.querySelector("#variable-ecriture").checked
                };
                await envoyerRequete(
                    variableId
                        ? `/api/automates/${automateId}/variables/${variableId}`
                        : `/api/automates/${automateId}/variables`,
                    {
                        method: variableId ? "PUT" : "POST",
                        body: JSON.stringify(contenu)
                    }
                );
                afficherMessage(
                    messageVariable,
                    variableId
                        ? "Variable modifiée. Les mesures historiques ont été conservées."
                        : "Variable ajoutée."
                );
                terminerModificationVariable();
                await chargerConfigurations();
            } catch (erreur) {
                afficherMessage(messageVariable, erreur.message, true);
            } finally {
                bouton.disabled = selectAutomate.value === "";
            }
        });

        boutonAnnulerVariable.addEventListener("click", terminerModificationVariable);

        await chargerConfigurations();
    } catch (erreur) {
        afficherMessage(messageListe, erreur.message, true);
        if (Number(erreur.status) === 401) {
            window.location.href = "../index.html";
            return;
        }
    }
}
