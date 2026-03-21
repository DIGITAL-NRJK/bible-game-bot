// ============================================
// COUVRE-FEU — Gestion des plages horaires
// ============================================

/**
 * Vérifie si le groupe est dans sa plage horaire autorisée.
 * Par défaut : 06h-22h (fuseau Africa/Douala).
 *
 * @param {object} groupe - Le groupe depuis la BDD
 * @returns {{ autorise: boolean, message: string }}
 */
function verifierCouvrefeu(groupe) {
  const fuseau = groupe.fuseau_horaire || "Europe/Paris";
  const ouverture = groupe.heure_ouverture || "06:00";
  const fermeture = groupe.heure_fermeture || "22:00";

  // Obtenir l'heure locale dans le fuseau du groupe
  const maintenant = new Date();
  const heureLocale = maintenant.toLocaleTimeString("fr-FR", {
    timeZone: fuseau,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  // Comparer les heures (format "HH:MM")
  const estAutorise = heureLocale >= ouverture && heureLocale < fermeture;

  if (!estAutorise) {
    return {
      autorise: false,
      message:
        `🌙 Le bot est en mode couvre-feu !\n` +
        `Horaires de jeu : ${ouverture} — ${fermeture}\n` +
        `Il est actuellement ${heureLocale} (${fuseau}).\n` +
        `Reviens pendant les heures de jeu !`,
    };
  }

  return { autorise: true, message: "" };
}

module.exports = { verifierCouvrefeu };
