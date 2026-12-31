// Sérialise les lectures-écritures qui portent sur la même clé.
// Suffisant tant que le bot tourne en un seul processus.

const files = new Map();

function avecVerrou(cle, tache) {
  const precedent = files.get(cle) || Promise.resolve();
  const courant = precedent.catch(() => {}).then(tache);
  files.set(cle, courant);
  const nettoyer = () => { if (files.get(cle) === courant) files.delete(cle); };
  courant.then(nettoyer, nettoyer);
  return courant;
}

module.exports = { avecVerrou };
