const ModbusRTU = require("modbus-serial");
const db = require("./config");
const { convertirValeur } = require("./convertir-valeur");

let lectureEnCours = false;

// Dernière tentative de lecture pour chaque variable
const dernieresLectures = new Map();
const prochaineTentativeParAutomate = new Map();
const delaiReconnexionParAutomate = new Map();

async function lireAutomates() {
    if (lectureEnCours) return;
    lectureEnCours = true;

    try {
        const [automates] = await db.query(`
            SELECT id, nom, adresse_ip, port_modbus, unite_id
            FROM automates
            WHERE actif = TRUE
        `);

        for (const automate of automates) {
            const maintenant = Date.now();
            if ((prochaineTentativeParAutomate.get(automate.id) || 0) > maintenant) {
                continue;
            }

            const client = new ModbusRTU();
            let connexionEtablie = false;

            try {
                const adresse =
                    automate.adresse_ip === "localhost" ||
                    automate.adresse_ip === "127.0.0.1"
                        ? "host.docker.internal"
                        : automate.adresse_ip;

                await client.connectTCP(adresse, {
                    port: automate.port_modbus,
                    timeout: 2000
                });
                connexionEtablie = true;
                prochaineTentativeParAutomate.delete(automate.id);
                delaiReconnexionParAutomate.delete(automate.id);

                client.setID(automate.unite_id);
                client.setTimeout(2000);

                const [variables] = await db.query(
                    `SELECT id, nom, adresse_registre,
                        type_registre, type_donnee, unite,
                        facteur_conversion, offset_conversion,
                        intervalle_ms
                    FROM variables
                    WHERE automate_id = ? AND actif = TRUE`,
                    [automate.id]
                );

                for (const variable of variables) {
                    const maintenant = Date.now();
                    const intervalle = Math.max(
                        100,
                        Number(variable.intervalle_ms) || 500
                    );

                    const derniereLecture =
                        dernieresLectures.get(variable.id) || 0;

                    // Attendre que l'intervalle configuré soit écoulé
                    if (maintenant - derniereLecture < intervalle) {
                        continue;
                    }

                    // Enregistrer le début de la tentative
                    dernieresLectures.set(variable.id, maintenant);

                    try {
                        let valeur;
                        const adresseRegistre =
                            variable.adresse_registre;

                        switch (variable.type_registre) {
                            case "holding": {
                                const nombreRegistres =
                                    ["int32", "uint32", "float32"].includes(
                                        variable.type_donnee
                                    ) ? 2 : 1;
                                const r =
                                    await client.readHoldingRegisters(
                                        adresseRegistre, nombreRegistres
                                    );
                                valeur = convertirValeur(
                                    r.data,
                                    variable.type_donnee
                                );
                                break;
                            }
                            case "input": {
                                const nombreRegistres =
                                    ["int32", "uint32", "float32"].includes(
                                        variable.type_donnee
                                    ) ? 2 : 1;
                                const r =
                                    await client.readInputRegisters(
                                        adresseRegistre, nombreRegistres
                                    );
                                valeur = convertirValeur(
                                    r.data,
                                    variable.type_donnee
                                );
                                break;
                            }
                            case "coil": {
                                const r = await client.readCoils(
                                    adresseRegistre, 1
                                );
                                valeur = r.data[0] ? 1 : 0;
                                break;
                            }
                            case "discrete": {
                                const r =
                                    await client.readDiscreteInputs(
                                        adresseRegistre, 1
                                    );
                                valeur = r.data[0] ? 1 : 0;
                                break;
                            }
                            default:
                                throw new Error(
                                    `Type de registre inconnu : ${variable.type_registre}`
                                );
                        }

                        // Application du facteur et de l'offset configurés en base
                        const facteur = Number(variable.facteur_conversion ?? 1);
                        const offset = Number(variable.offset_conversion ?? 0);

                        valeur = valeur * facteur + offset;

                        const [resultat] = await db.query(
                            `INSERT INTO mesures (variable_id, valeur)
                             SELECT id, ? FROM variables WHERE id = ? AND actif = TRUE`,
                            [valeur, variable.id]
                        );
                        if (resultat.affectedRows === 0) continue;

                        console.log(
                            `[${automate.nom}] ${variable.nom} : ${valeur} ${variable.unite || ""}`
                        );
                    } catch (error) {
                        console.error(
                            `Erreur de lecture de ${variable.nom} :`,
                            error.message
                        );
                    }
                }
            } catch (error) {
                if (!connexionEtablie) {
                    const delai = delaiReconnexionParAutomate.get(automate.id) || 1000;
                    prochaineTentativeParAutomate.set(
                        automate.id,
                        Date.now() + delai
                    );
                    delaiReconnexionParAutomate.set(
                        automate.id,
                        Math.min(delai * 2, 5000)
                    );
                }
                console.error(
                    `Connexion impossible à ${automate.nom} :`,
                    error.message
                );
            } finally {
                if (client.isOpen) {
                    client.close(() => {});
                } else if (!connexionEtablie) {
                    client.destroy(() => {});
                }
            }
        }
    } catch (error) {
        console.error(
            "Erreur du cycle de lecture :",
            error.message
        );
    } finally {
        lectureEnCours = false;
    }
}

module.exports = { lireAutomates };
