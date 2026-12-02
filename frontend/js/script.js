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

// Les pages d'application partagent la même navigation. Le lien réservé aux
// administrateurs reste masqué tant que le rôle de la session n'est pas vérifié.
const liensAdministration = document.querySelectorAll("[data-admin-only]");

if (liensAdministration.length > 0) {
    envoyerRequete("/api/session")
        .then(({ utilisateur }) => {
            const estAdministrateur = utilisateur?.role === "admin";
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
        if (erreur.message.includes("401")) {
            window.location.replace("../index.html");
            return;
        }

        nomUtilisateur.textContent = "Session indisponible";
        roleUtilisateur.textContent = "Vérifiez le serveur";
        console.error("Erreur de session :", erreur);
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

    function actualiserEtiquetteFraicheur(element, variable) {
        const horodatage = variable.date_derniere_mesure;
        if (!horodatage) {
            element.textContent = "Aucune mesure reçue";
            element.classList.add("mesure-perimee");
            element.hidden = false;
            return;
        }

        const date = new Date(horodatage);
        const age = Date.now() - date.getTime();
        const intervalleMax = Math.max(
            15000,
            (Number(variable.intervalle_ms) || 2000) * 3
        );
        const mesurePerimee = !Number.isFinite(date.getTime()) || age > intervalleMax;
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
                nombreVariables.textContent = variables.length;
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
                .filter(affichage => Boolean(affichage.visible))
                .sort((a, b) =>
                    Number(a.ordre_affichage) - Number(b.ordre_affichage) ||
                    Number(a.id) - Number(b.id)
                );

            const signatureAffichage = JSON.stringify({
                variables: variables.map(variable => [
                    variable.id,
                    variable.nom,
                    variable.derniere_valeur,
                    variable.date_derniere_mesure,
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
                    reglage.preference_id,
                    reglage.borne_min,
                    reglage.borne_max,
                    reglage.seuil_avertissement_pct
                ]),
                tailles: taillesAffichages.map(reglage => [
                    reglage.preference_id,
                    reglage.taille
                ])
            });

            if (signatureAffichage === signatureDernierAffichage) return;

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
                const tailleDemandee =
                    taillesAffichagesParId.get(Number(affichage.id)) || "auto";
                const tailleEffective = tailleDemandee === "auto"
                    ? type === "graphique" ? "large" : "compact"
                    : tailleDemandee;
                carte.className = `carte-mesure taille-affichage-${tailleEffective}`;

                const titre = document.createElement("h3");
                titre.textContent =
                    affichage.titre?.trim() ||
                    affichage.nom_variable ||
                    variable.nom;

                const valeur = document.createElement("strong");
                valeur.className = "valeur-mesure";


                const derniereValeur = variable.derniere_valeur;
                const unite = variable.unite || "";

                const valeurDisponible =
                    derniereValeur !== null &&
                    derniereValeur !== undefined &&
                    Number.isFinite(Number(derniereValeur));

                valeur.textContent = valeurDisponible
                    ? `${Number(derniereValeur).toLocaleString("fr-FR", {
                        maximumFractionDigits: 2
                    })}${unite ? ` ${unite}` : ""}`
                    : "En attente…";

                const actualite = document.createElement("small");
                actualite.className = "date-mesure";
                actualite.dataset.fraicheurVariable = String(variable.id);
                actualite.dataset.typeAffichage = type;
                actualiserEtiquetteFraicheur(actualite, variable);
                carte.append(titre, valeur, actualite);

                if (type === "valeur") {
                    carte.classList.add("affichage-valeur");
                }

                if (type === "carte") {
                    carte.classList.add("affichage-carte");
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
                            : "Bornes provisoires calculées depuis l’historique ; définis-les dans Personnalisation.";
                    } catch (erreur) {
                        legende.textContent = "Réglages de jauge indisponibles.";
                        console.error("Erreur de jauge :", erreur);
                    }
                }

                if (type === "graphique") {
                    carte.classList.add("affichage-graphique");

                    const sousTitre = document.createElement("small");
                    sousTitre.textContent =
                        `Historique des ${affichage.periode_minutes} dernières minutes`;
                    carte.appendChild(sousTitre);

                    try {
                        const historique = await envoyerRequete(
                            `/api/historique/variables/${variable.id}/mesures?periode_minutes=${Number(affichage.periode_minutes) || 60}`
                        );

                        const points = historique
                            .map(m => ({
                                valeur: Number(m.valeur),
                                date: m.date_mesure
                            }))
                            .filter(p => Number.isFinite(p.valeur));

                        if (points.length < 2) {
                            const message = document.createElement("p");
                            message.className = "message";
                            message.textContent =
                                "Pas assez de mesures pour tracer le graphique.";
                            carte.appendChild(message);
                        } else {
                            const svgNS = "http://www.w3.org/2000/svg";
                            const svg = document.createElementNS(svgNS, "svg");

                            svg.setAttribute("viewBox", "0 0 640 280");
                            svg.setAttribute("role", "img");
                            svg.setAttribute(
                                "aria-label",
                                `Évolution de ${titre.textContent}`
                            );
                            svg.classList.add("graphique-svg");

                            const valeurs = points.map(p => p.valeur);
                            let min = Math.min(...valeurs);
                            let max = Math.max(...valeurs);

                            if (min === max) {
                                const marge = Math.abs(min) * 0.1 || 1;
                                min -= marge;
                                max += marge;
                            }

                            const margeGauche = 72;
                            const margeDroite = 14;
                            const margeHaut = 14;
                            const margeBas = 34;
                            const largeur = 640 - margeGauche - margeDroite;
                            const hauteur = 280 - margeHaut - margeBas;

                            const creerElementSvg = (nom, attributs, texte) => {
                                const element = document.createElementNS(svgNS, nom);
                                Object.entries(attributs).forEach(([cle, valeur]) =>
                                    element.setAttribute(cle, String(valeur))
                                );
                                if (texte !== undefined) element.textContent = texte;
                                return element;
                            };

                            const formatValeur = valeur => Number(valeur).toLocaleString(
                                "fr-FR",
                                { maximumFractionDigits: 2 }
                            );

                            for (let index = 0; index <= 4; index += 1) {
                                const ratio = index / 4;
                                const y = margeHaut + ratio * hauteur;
                                const valeurAxe = max - ratio * (max - min);
                                svg.appendChild(creerElementSvg("line", {
                                    x1: margeGauche, y1: y,
                                    x2: margeGauche + largeur, y2: y,
                                    class: "graphique-grille"
                                }));
                                svg.appendChild(creerElementSvg("text", {
                                    x: margeGauche - 9, y: y + 4,
                                    "text-anchor": "end", class: "graphique-etiquette"
                                }, `${formatValeur(valeurAxe)}${unite ? ` ${unite}` : ""}`));
                            }

                            svg.appendChild(creerElementSvg("line", {
                                x1: margeGauche, y1: margeHaut,
                                x2: margeGauche, y2: margeHaut + hauteur,
                                class: "graphique-axe"
                            }));
                            svg.appendChild(creerElementSvg("line", {
                                x1: margeGauche, y1: margeHaut + hauteur,
                                x2: margeGauche + largeur, y2: margeHaut + hauteur,
                                class: "graphique-axe"
                            }));

                            const coordonnees = points.map((point, index) => {
                                const x = margeGauche +
                                    index / (points.length - 1) * largeur;

                                const y = margeHaut + hauteur -
                                    (point.valeur - min) / (max - min) * hauteur;

                                return `${x},${y}`;
                            }).join(" ");

                            const ligne = document.createElementNS(
                                svgNS,
                                "polyline"
                            );

                            ligne.setAttribute("points", coordonnees);
                            ligne.setAttribute("fill", "none");
                            ligne.setAttribute("class", "graphique-ligne");
                            ligne.setAttribute("stroke-linejoin", "round");
                            ligne.setAttribute("stroke-linecap", "round");

                            svg.appendChild(ligne);

                            [0, points.length - 1].forEach(index => {
                                const date = new Date(points[index].date);
                                const etiquetteDate = Number.isNaN(date.getTime())
                                    ? ""
                                    : date.toLocaleTimeString("fr-FR", {
                                        hour: "2-digit", minute: "2-digit"
                                    });
                                const x = margeGauche + index * largeur;
                                svg.appendChild(creerElementSvg("text", {
                                    x, y: margeHaut + hauteur + 22,
                                    "text-anchor": index === 0 ? "start" : "end",
                                    class: "graphique-etiquette"
                                }, etiquetteDate));
                            });

                            carte.appendChild(svg);

                            const legende = document.createElement("small");
                            legende.className = "legende-graphique";
                            legende.textContent =
                                `${points.length} mesures · ${unite ? `Unité : ${unite} · ` : ""}` +
                                `Min. ${formatValeur(min)}${unite ? ` ${unite}` : ""} · ` +
                                `Max. ${formatValeur(max)}${unite ? ` ${unite}` : ""}`;

                            carte.appendChild(legende);
                        }
                    } catch (erreur) {
                        const message = document.createElement("p");
                        message.className = "message erreur";
                        message.textContent = "Impossible de charger le graphique.";
                        carte.appendChild(message);

                        console.error("Erreur de graphique :", erreur);
                    }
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

/* ==========================================
   PAGE PARAMÈTRES DU DASHBOARD
   ========================================== */

const listePreferences = document.querySelector("#liste-preferences");

if (listePreferences) {
    initialiserPageParametres();
}

async function initialiserPageParametres() {
    const message = document.querySelector("#message-parametres");
    const boutonEnregistrer = document.querySelector("#bouton-enregistrer-preferences");

    try {
        // 1. Récupérer les informations de l'utilisateur connecté
        const session = await envoyerRequete("/api/session");

        if (session.utilisateur) {
            const nom = document.querySelector("#nom-utilisateur");
            const role = document.querySelector("#role-utilisateur");

            if (nom) {
                nom.textContent = session.utilisateur.identifiant;
            }

            if (role) {
                const roles = {
                    admin: "Administrateur",
                    operateur: "Opérateur",
                    utilisateur: "Utilisateur"
                };

                role.textContent =
                    roles[session.utilisateur.role] ||
                    session.utilisateur.role;
            }
        }

        // 2. Récupérer les variables disponibles
        const variables = await envoyerRequete("/api/variables");

        // 3. Récupérer les préférences déjà enregistrées
        const preferences = await envoyerRequete(
            "/api/preferences-affichage"
        );

        // Associer chaque préférence à son identifiant de variable
        const preferencesParVariable = new Map(
            preferences.map(preference => [
                Number(preference.variable_id),
                preference
            ])
        );

        // Préparer la liste des variables à afficher
        listePreferences.replaceChildren();

        if (variables.length === 0) {
            message.textContent =
                "Aucune variable disponible. Configure d'abord un automate et ses variables.";
            boutonEnregistrer.disabled = true;
            return;
        }

        // 4. Créer une ligne de réglages pour chaque variable
        variables.forEach((variable, index) => {
            const preference = preferencesParVariable.get(
                Number(variable.id)
            );

            const ligne = document.createElement("div");
            ligne.className = "ligne-preference";
            ligne.dataset.variableId = variable.id;

            // Informations de la variable
            const infos = document.createElement("div");
            infos.className = "infos-variable";

            const nomVariable = document.createElement("strong");
            nomVariable.textContent = variable.nom;

            const detailsVariable = document.createElement("small");
            detailsVariable.textContent =
                "Registre " + variable.adresse_registre +
                (variable.unite ? " · " + variable.unite : "");

            infos.append(nomVariable, detailsVariable);

            // Choix de la visibilité
            const labelVisibilite = document.createElement("label");
            labelVisibilite.className =
                "champ-preference champ-visibilite";
            labelVisibilite.textContent = "Afficher";

            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.className = "preference-visible";
            checkbox.checked = preference
                ? Boolean(preference.visible)
                : true;

            labelVisibilite.appendChild(checkbox);

            // Choix du type d'affichage
            const labelType = document.createElement("label");
            labelType.className = "champ-preference";
            labelType.textContent = "Type d'affichage";

            const selectType = document.createElement("select");
            selectType.className = "preference-type";

            const typesAffichage = [
                { valeur: "valeur", texte: "Valeur simple" },
                { valeur: "carte", texte: "Carte" },
                { valeur: "jauge", texte: "Jauge" },
                { valeur: "graphique", texte: "Graphique" }
            ];

            typesAffichage.forEach(type => {
                const option = document.createElement("option");
                option.value = type.valeur;
                option.textContent = type.texte;
                selectType.appendChild(option);
            });

            selectType.value = preference
                ? preference.type_affichage
                : "carte";

            labelType.appendChild(selectType);

            // Choix de l'ordre d'affichage
            const labelOrdre = document.createElement("label");
            labelOrdre.className = "champ-preference";
            labelOrdre.textContent = "Ordre d'affichage";

            const inputOrdre = document.createElement("input");
            inputOrdre.type = "number";
            inputOrdre.className = "preference-ordre";
            inputOrdre.min = "0";
            inputOrdre.step = "1";
            inputOrdre.required = true;
            inputOrdre.value = preference
                ? preference.ordre_affichage
                : index + 1;

            labelOrdre.appendChild(inputOrdre);

            ligne.append(
                infos,
                labelVisibilite,
                labelType,
                labelOrdre
            );

            listePreferences.appendChild(ligne);
        });

        message.textContent =
            "Modifie les options ci-dessous, puis enregistre tes préférences.";

        boutonEnregistrer.disabled = false;

        // 5. Enregistrer les préférences de l'utilisateur
        boutonEnregistrer.addEventListener("click", async () => {
            const lignes = listePreferences.querySelectorAll(
                ".ligne-preference"
            );

            const nouvellesPreferences = [];
            let formulaireValide = true;

            lignes.forEach(ligne => {
                const champOrdre = ligne.querySelector(
                    ".preference-ordre"
                );

                const ordre = Number(champOrdre.value);

                if (
                    champOrdre.value.trim() === "" ||
                    !Number.isInteger(ordre) ||
                    ordre < 0
                ) {
                    champOrdre.setCustomValidity(
                        "Saisis un nombre entier positif ou nul."
                    );
                    champOrdre.reportValidity();
                    formulaireValide = false;
                    return;
                }

                champOrdre.setCustomValidity("");

                nouvellesPreferences.push({
                    variable_id: Number(ligne.dataset.variableId),
                    visible: ligne.querySelector(
                        ".preference-visible"
                    ).checked,
                    type_affichage: ligne.querySelector(
                        ".preference-type"
                    ).value,
                    ordre_affichage: ordre
                });
            });

            if (!formulaireValide) {
                message.textContent =
                    "Vérifie les ordres d'affichage avant d'enregistrer.";
                return;
            }

            boutonEnregistrer.disabled = true;
            message.textContent = "Enregistrement en cours...";

            try {
                const resultat = await envoyerRequete(
                    "/api/preferences-affichage",
                    {
                        method: "PUT",
                        body: JSON.stringify({
                            preferences: nouvellesPreferences
                        })
                    }
                );

                message.textContent =
                    resultat.message ||
                    "Préférences enregistrées avec succès.";
            } catch (erreur) {
                message.textContent =
                    "Erreur lors de l'enregistrement : " +
                    erreur.message;
            } finally {
                boutonEnregistrer.disabled = false;
            }
        });

    } catch (erreur) {
        console.error(
            "Erreur lors du chargement des paramètres :",
            erreur
        );

        message.textContent =
            "Impossible de charger les paramètres : " +
            erreur.message;
    }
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
    const champPeriode = document.querySelector("#affichage-periode");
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

        const variables = await envoyerRequete("/api/variables");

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

        async function chargerAffichages() {
            try {
                [affichages, reglagesJauges, taillesAffichages] = await Promise.all([
                    envoyerRequete("/api/preferences-affichage"),
                    envoyerRequete("/api/jauges"),
                    envoyerRequete("/api/tailles-affichage")
                ]);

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

                    const details = document.createElement("small");
                    details.textContent =
                        `Variable : ${affichage.nom_variable} · ` +
                        `Type : ${affichage.type_affichage} · ` +
                        `Taille : ${taillesAffichages.find(taille => Number(taille.preference_id) === Number(affichage.id))?.taille || "auto"} · ` +
                        `Période : ${affichage.periode_minutes} min · ` +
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
                        champTaille.value = taillesAffichages.find(
                            taille => Number(taille.preference_id) === Number(affichage.id)
                        )?.taille || "auto";
                        champPeriode.value = affichage.periode_minutes;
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
            champId.value = "";
            champTaille.value = "auto";
            champPeriode.value = "60";
            champBorneMin.value = "";
            champBorneMax.value = "";
            champSeuilJauge.value = "15";
            champOrdre.value = String(affichages.length + 1);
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
            const periode = Number(champPeriode.value);
            const ordre = Number(champOrdre.value);

            if (!variableId) {
                afficherMessage(
                    messageFormulaire,
                    "Choisis une variable.",
                    true
                );
                return;
            }

            if (
                !Number.isInteger(periode) ||
                periode < 1 ||
                periode > 525600 ||
                !Number.isInteger(ordre) ||
                ordre < 0
            ) {
                afficherMessage(
                    messageFormulaire,
                    "La période doit être comprise entre 1 et 525600 minutes et l'ordre doit être un entier positif ou nul.",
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
                periode_minutes: periode,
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

        if (erreur.message.includes("401")) {
            window.location.replace("../index.html");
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

    let mesuresActuelles = [];
    let variableActuelle = null;
    let variables = [];
    let plageSelectionnee = null;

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

        boutonRechercher.disabled = true;
        boutonExporter.disabled = true;

        afficherMessage(
            message,
            "Récupération des mesures en cours..."
        );

        tableau.replaceChildren();

        try {
            const parametres = new URLSearchParams();
            if (plagePersonnalisee) {
                parametres.set(
                    "date_debut",
                    new Date(debutSaisi).toISOString()
                );
                parametres.set(
                    "date_fin",
                    (() => {
                        const finIncluse = new Date(finSaisie);
                        finIncluse.setSeconds(59, 999);
                        return finIncluse.toISOString();
                    })()
                );
                plageSelectionnee = `${debutSaisi}_${finSaisie}`;
            } else if (toutes) {
                parametres.set("toutes", "1");
                plageSelectionnee = "complet";
            } else {
                parametres.set("periode_minutes", String(periode));
                plageSelectionnee = `${periode}min`;
            }
            const urlHistorique =
                `/api/historique/variables/${variableId}/mesures?${parametres}`;

            const mesures = await envoyerRequete(urlHistorique);

            mesuresActuelles = mesures;
            variableActuelle = variables.find(
                variable => Number(variable.id) === variableId
            );

            nombreMesures.textContent =
                `${mesures.length} mesure(s) récupérée(s).`;

            if (!toutes && mesures.length === 20000) {
                afficherMessage(
                    message,
                    "Limite de 20 000 mesures atteinte : réduisez la période avant l’export.",
                    true
                );
            }

            if (mesures.length === 0) {
                const ligne = document.createElement("tr");
                const cellule = document.createElement("td");

                cellule.colSpan = 2;
                cellule.textContent =
                    "Aucune mesure trouvée pour cette période.";

                ligne.appendChild(cellule);
                tableau.appendChild(ligne);

                afficherMessage(
                    message,
                    "Recherche terminée. Aucune mesure disponible."
                );

                return;
            }

            // Affichage des mesures du plus récent au plus ancien.
            const fragment = document.createDocumentFragment();

            [...mesures].reverse().forEach(mesure => {
                const ligne = document.createElement("tr");

                const celluleDate = document.createElement("td");
                const celluleValeur = document.createElement("td");

                celluleDate.textContent = new Date(
                    mesure.date_mesure
                ).toLocaleString("fr-FR");

                celluleValeur.textContent =
                    `${Number(mesure.valeur).toLocaleString("fr-FR", {
                        maximumFractionDigits: 4
                    })}${variableActuelle.unite
                        ? ` ${variableActuelle.unite}`
                        : ""
                    }`;

                ligne.append(celluleDate, celluleValeur);
                fragment.appendChild(ligne);
            });

            tableau.appendChild(fragment);

            boutonExporter.disabled = false;

            afficherMessage(
                message,
                "Historique récupéré avec succès."
            );

        } catch (erreur) {
            mesuresActuelles = [];
            variableActuelle = null;

            nombreMesures.textContent =
                "Erreur lors de la recherche.";

            afficherMessage(
                message,
                `Impossible de récupérer l'historique : ${erreur.message}`,
                true
            );

            console.error("Erreur historique :", erreur);

        } finally {
            boutonRechercher.disabled = false;
        }
    }

    boutonRechercher.addEventListener(
        "click",
        rechercherHistorique
    );

    // Export CSV des mesures récupérées.
    boutonExporter.addEventListener("click", () => {
        if (
            mesuresActuelles.length === 0 ||
            !variableActuelle
        ) {
            afficherMessage(
                message,
                "Aucune mesure à exporter.",
                true
            );
            return;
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

        if (erreur.message.includes("401")) {
            window.location.replace("../index.html");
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

        if (utilisateur.role !== "admin") {
            afficherMessage(
                messageListe,
                "Cette page est réservée aux administrateurs.",
                true
            );
            formulaireAutomate.querySelectorAll("input, button").forEach(champ => {
                champ.disabled = true;
            });
            formulaireVariable.querySelectorAll("input, select, button").forEach(champ => {
                champ.disabled = true;
            });
            return;
        }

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

            liste.replaceChildren();
            for (const automate of automates) {
                const bloc = document.createElement("article");
                bloc.className = "ligne-preference";
                const titre = document.createElement("strong");
                titre.textContent = `${automate.nom} (${automate.adresse_ip}:${automate.port_modbus})`;
                const details = document.createElement("small");
                details.textContent = `Identifiant Modbus ${automate.unite_id} · ${automate.actif ? "Actif" : "Inactif"}`;
                bloc.append(titre, details);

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
                }
                if (variables.length === 0) {
                    const vide = document.createElement("small");
                    vide.textContent = "Aucune variable configurée.";
                    bloc.appendChild(vide);
                }
                liste.appendChild(bloc);
            }

            messageListe.textContent = automates.length
                ? `${automates.length} automate(s) configuré(s).`
                : "Aucun automate. Ajoutez-en un pour commencer.";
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
        if (erreur.message.includes("401")) {
            window.location.replace("../index.html");
        }
    }
}
