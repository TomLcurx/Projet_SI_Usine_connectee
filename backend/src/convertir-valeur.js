/**
 * Convertit les mots Modbus (ordre réseau : mot fort en premier)
 * en valeur numérique selon le type déclaré.
 */
function convertirValeur(registres, typeDonnee) {
    if (!Array.isArray(registres) || registres.length === 0) {
        throw new Error("Aucun registre Modbus reçu.");
    }

    const premier = Number(registres[0]);

    if (!Number.isInteger(premier) || premier < 0 || premier > 65535) {
        throw new Error("Valeur de registre Modbus invalide.");
    }

    if (typeDonnee === "boolean") {
        return premier === 0 ? 0 : 1;
    }

    if (typeDonnee === "uint16") {
        return premier;
    }

    if (typeDonnee === "int16") {
        return premier > 32767 ? premier - 65536 : premier;
    }

    if (!["int32", "uint32", "float32"].includes(typeDonnee)) {
        throw new Error(`Type de donnée inconnu : ${typeDonnee}`);
    }

    if (registres.length < 2) {
        throw new Error(`Le type ${typeDonnee} nécessite deux registres Modbus.`);
    }

    const second = Number(registres[1]);
    if (!Number.isInteger(second) || second < 0 || second > 65535) {
        throw new Error("Valeur de registre Modbus invalide.");
    }

    const octets = Buffer.allocUnsafe(4);
    octets.writeUInt16BE(premier, 0);
    octets.writeUInt16BE(second, 2);

    let valeur;
    if (typeDonnee === "int32") valeur = octets.readInt32BE(0);
    else if (typeDonnee === "uint32") valeur = octets.readUInt32BE(0);
    else valeur = octets.readFloatBE(0);

    if (!Number.isFinite(valeur)) {
        throw new Error("La valeur Modbus décodée n'est pas finie.");
    }

    return valeur;
}

module.exports = { convertirValeur };
