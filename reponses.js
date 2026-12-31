// Comparaison stricte des réponses tapées dans le chat.
// Un message qui se contente de CONTENIR la réponse (liste de noms) est refusé.

const ARTICLES = new Set(["le", "la", "les", "l", "un", "une"]);
const AMORCES = [["c", "est"], ["je", "pense", "que", "c", "est"], ["je", "dis"], ["reponse"]];

function mots(texte) {
  return String(texte)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/œ/g, "oe")
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const sansArticles = (liste) => liste.filter((m) => !ARTICLES.has(m));

function sansAmorce(liste) {
  const amorce = AMORCES.filter((a) => a.every((m, i) => liste[i] === m)).sort((a, b) => b.length - a.length)[0];
  return amorce ? liste.slice(amorce.length) : liste;
}

// Devinette : le message doit être la réponse elle-même.
function estBonneDevinette(texte, attendu) {
  const donne = sansArticles(sansAmorce(mots(texte))).join(" ");
  return donne !== "" && donne === sansArticles(mots(attendu)).join(" ");
}

// Mémorisation : soit exactement les mots manquants (ordre libre), soit le verset entier.
function estBonneMemorisation(texte, motsAttendus, verset) {
  const donne = mots(texte);
  if (donne.length === 0) return false;
  const cle = (liste) => sansArticles(liste).sort().join(" ");
  if (cle(donne) === cle(mots(motsAttendus))) return true;
  return Boolean(verset) && donne.join(" ") === mots(verset).join(" ");
}

module.exports = { estBonneDevinette, estBonneMemorisation };
