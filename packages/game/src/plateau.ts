// Règles du plateau « La Traversée ». Fonctions pures : le hasard et l'heure sont fournis par le serveur.
import { estBonneDevinette, estBonneMemorisation } from "./reponses";

export const DEFIS = ["par_coeur", "ordre", "qui_a_dit", "qui_suis_je", "qcm"] as const;
export type Defi = (typeof DEFIS)[number];
export type Theme = "theologie" | "histoire-eglise" | "peres-eglise";
export const THEMES_BOSS: readonly Theme[] = ["theologie", "histoire-eglise", "peres-eglise"];

export type TypeCase = Defi | "depart" | "malus" | "joker" | "boss";

const CODES: Record<string, TypeCase> = { P: "par_coeur", O: "ordre", A: "qui_a_dit", S: "qui_suis_je", Q: "qcm", X: "malus", J: "joker" };
/** 40 cases en spirale, puis le Boss Final au centre. */
export const CASES: readonly TypeCase[] = [
  "depart",
  ..."QOSAPXQSOAJPXQASOPXJQOAPXSQOPJAXSQPAOXS".split("").map((c) => CODES[c]!),
  "boss",
];
export const FIN = CASES.length - 1;

export const MIN_JOUEURS = 2;
export const MAX_JOUEURS = 6;

const DELAI = { lancer: 60_000, joker: 30_000, vol: 20_000, correction: 10_000 };

export interface Joueur {
  id: string;
  pseudo: string;
  niveau: number;
  case: number;
  passe: boolean;
  moitie: boolean;
}

/** Une question prête à jouer. « solution » ne quitte jamais le serveur avant la correction. */
export interface Enigme {
  cle: string;
  genre: "choix" | "devinette" | "trous" | "verset" | "ordre";
  enonce: string;
  choix?: string[];
  indices?: string[];
  reference: string | null;
  solution: string;
  /** Article ou passage à lire ensuite. Son adresse trahit la réponse : il ne sort qu'avec la correction. */
  lien?: string | null;
  /** Verset complet, accepté à la place des seuls mots manquants. */
  verset?: string;
}

export interface Demande {
  defi: Defi;
  theme: Theme | null;
  niveau: number;
}

export interface Correction {
  juste: boolean;
  solution: string;
  reference: string | null;
  lien: string | null;
  /** Ce que chacun a répondu, montré à tous avec la correction. */
  reponses: { id: string; pseudo: string; texte: string }[];
  /** Joueur qui a pris la case après l'échec. */
  vol: string | null;
}

export interface Partie {
  reponses?: Correction["reponses"];
  code: string;
  hote: string;
  joueurs: Joueur[];
  tour: number;
  phase: "salon" | "lancer" | "joker" | "tirage" | "question" | "vol" | "correction" | "fini";
  de: number | null;
  demande: Demande | null;
  enigme: Enigme | null;
  boss: { rang: number; justes: number; themes: Theme[] } | null;
  correction: Correction | null;
  /** Adversaires ayant déjà tenté leur chance pendant la reprise. */
  tentes: string[];
  echeance: number | null;
  gagnant: string | null;
  journal: string[];
  vues: string[];
}

export class CoupRefuse extends Error {}
const refuser = (message: string): never => {
  throw new CoupRefuse(message);
};

export function nouvellePartie(code: string, hote: Pick<Joueur, "id" | "pseudo" | "niveau">): Partie {
  return {
    code, hote: hote.id, joueurs: [entrant(hote)], tour: 0, phase: "salon", de: null, demande: null, enigme: null,
    boss: null, correction: null, tentes: [], echeance: null, gagnant: null, journal: [], vues: [],
  };
}

const entrant = (j: Pick<Joueur, "id" | "pseudo" | "niveau">): Joueur => ({ id: j.id, pseudo: j.pseudo, niveau: j.niveau, case: 0, passe: false, moitie: false });

export function rejoindre(p: Partie, j: Pick<Joueur, "id" | "pseudo" | "niveau">) {
  const deja = p.joueurs.find((x) => x.id === j.id);
  if (deja) {
    if (p.phase === "salon") deja.niveau = j.niveau;
    return;
  }
  if (p.phase !== "salon") refuser("La partie a déjà commencé.");
  if (p.joueurs.length >= MAX_JOUEURS) refuser("La partie est complète.");
  p.joueurs.push(entrant(j));
}

export function quitterSalon(p: Partie, id: string) {
  if (p.phase !== "salon") return;
  p.joueurs = p.joueurs.filter((j) => j.id !== id);
  if (p.hote === id && p.joueurs[0]) p.hote = p.joueurs[0].id;
}

const actif = (p: Partie) => p.joueurs[p.tour]!;
const noter = (p: Partie, texte: string) => {
  p.journal = [texte, ...p.journal].slice(0, 8);
};

export function demarrer(p: Partie, id: string, maintenant: number) {
  if (p.phase !== "salon") refuser("La partie a déjà commencé.");
  if (id !== p.hote) refuser("Seul le créateur lance la partie.");
  if (p.joueurs.length < MIN_JOUEURS) refuser(`Il faut au moins ${MIN_JOUEURS} joueurs.`);
  p.phase = "lancer";
  p.tour = 0;
  p.echeance = maintenant + DELAI.lancer;
}

function tourSuivant(p: Partie, maintenant: number) {
  for (let i = 0; i < p.joueurs.length; i++) {
    p.tour = (p.tour + 1) % p.joueurs.length;
    const j = actif(p);
    if (!j.passe) break;
    j.passe = false;
    noter(p, `${j.pseudo} passe son tour.`);
  }
  Object.assign(p, { phase: "lancer", demande: null, enigme: null, boss: null, correction: null, tentes: [], echeance: maintenant + DELAI.lancer });
}

function demander(p: Partie, defi: Defi, theme: Theme | null = null) {
  p.phase = "tirage";
  p.demande = { defi, theme, niveau: actif(p).niveau };
  p.reponses = [];
  p.enigme = null;
  p.correction = null;
  p.tentes = [];
  p.echeance = null;
}

function melanger<T>(liste: readonly T[], hasard: () => number): T[] {
  const copie = [...liste];
  for (let i = copie.length - 1; i > 0; i--) {
    const j = Math.floor(hasard() * (i + 1));
    [copie[i], copie[j]] = [copie[j]!, copie[i]!];
  }
  return copie;
}

export function lancer(p: Partie, id: string, maintenant: number, hasard: () => number) {
  if (p.phase !== "lancer") refuser("Ce n'est pas le moment de lancer le dé.");
  const j = actif(p);
  if (j.id !== id) refuser("Ce n'est pas ton tour.");
  if (j.case < FIN) {
    p.de = 1 + Math.floor(hasard() * 6);
    j.case = Math.min(FIN, j.case + p.de);
    noter(p, `${j.pseudo} fait ${p.de}.`);
  }
  const type = CASES[j.case]!;
  if (type === "boss") {
    p.boss = { rang: 0, justes: 0, themes: melanger(THEMES_BOSS, hasard) };
    noter(p, `${j.pseudo} affronte le Boss Final !`);
    return demander(p, "qcm", p.boss.themes[0]!);
  }
  if (type === "joker") {
    p.phase = "joker";
    p.echeance = maintenant + DELAI.joker;
    return;
  }
  if (type === "malus") {
    malus(p, hasard);
    return tourSuivant(p, maintenant);
  }
  if (type === "depart") return tourSuivant(p, maintenant);
  demander(p, type);
}

const MALUS: ((p: Partie, j: Joueur) => string)[] = [
  (_, j) => ((j.case = Math.max(0, j.case - 3)), "recule de 3 cases"),
  (_, j) => ((j.case = Math.max(0, j.case - 5)), "recule de 5 cases"),
  (_, j) => ((j.passe = true), "passera son prochain tour"),
  (_, j) => ((j.moitie = true), "aura un chrono réduit de moitié"),
  (p, j) => {
    for (const autre of p.joueurs) if (autre !== j && autre.case < FIN) autre.case += 1;
    return "offre une case aux autres";
  },
  (p, j) => {
    const dernier = p.joueurs.filter((a) => a !== j).sort((a, b) => a.case - b.case)[0];
    if (!dernier || dernier.case >= j.case) return "échappe au malus";
    [dernier.case, j.case] = [j.case, dernier.case];
    return `échange sa place avec ${dernier.pseudo}`;
  },
];

function malus(p: Partie, hasard: () => number) {
  const j = actif(p);
  const effet = MALUS[Math.floor(hasard() * MALUS.length)]!(p, j);
  noter(p, `Malus : ${j.pseudo} ${effet}.`);
}

export function choisir(p: Partie, id: string, defi: string) {
  if (p.phase !== "joker") refuser("Pas de joker en cours.");
  if (actif(p).id !== id) refuser("Ce n'est pas ton tour.");
  if (!(DEFIS as readonly string[]).includes(defi)) refuser("Défi inconnu.");
  demander(p, defi as Defi);
}

const dureeEnigme = (e: Enigme) => ({ choix: 20_000, devinette: 40_000, trous: 45_000, verset: 90_000, ordre: 45_000 })[e.genre];

export function poser(p: Partie, enigme: Enigme, maintenant: number) {
  if (p.phase !== "tirage") return;
  const j = actif(p);
  p.phase = "question";
  p.enigme = enigme;
  p.vues.push(enigme.cle);
  p.echeance = maintenant + (j.moitie ? dureeEnigme(enigme) / 2 : dureeEnigme(enigme));
  j.moitie = false;
}

/** Aucune question disponible : le tour passe sans bloquer la partie. */
export function abandonnerTirage(p: Partie, maintenant: number) {
  if (p.phase !== "tirage") return;
  noter(p, "Aucune question disponible pour ce défi.");
  tourSuivant(p, maintenant);
}

// « par cœur » : les petites fautes de frappe sont tolérées.
// L'apostrophe oubliée (« quil ») ne compte pas comme une faute.
const mots = (t: string) => t.normalize("NFD").replace(/[\p{M}'’]/gu, "").toLowerCase().replace(/œ/g, "oe").split(/[^a-z0-9]+/).filter(Boolean);

function ecart<T>(a: readonly T[] | string, b: readonly T[] | string, pareil: (x: any, y: any) => boolean = Object.is): number {
  let ligne = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const suivante = [i];
    for (let k = 1; k <= b.length; k++) {
      suivante[k] = Math.min(ligne[k]! + 1, suivante[k - 1]! + 1, ligne[k - 1]! + (pareil(a[i - 1], b[k - 1]) ? 0 : 1));
    }
    ligne = suivante;
  }
  return ligne[b.length]!;
}

// Des noms différents à une lettre près : écrire l'un pour l'autre n'est pas une faute de frappe.
const NOMS = new Set("juda judas jude ammon amon aram abram joram joas joab simon simeon israel ismael haman hanan aman jonas jonan sara sarai".split(" "));
const motProche = (x: string, y: string) => x === y || (!NOMS.has(x) && y.length >= 5 && ecart(x, y) <= 1);

/** Verset entier : au plus un mot faux, oublié ou ajouté par tranche de dix. */
export function estBonVerset(texte: string, verset: string): boolean {
  const attendu = mots(verset);
  const donne = mots(texte);
  // La marge d'un mot sur dix ne couvre pas un autre personnage.
  if (donne.some((m) => NOMS.has(m) && !attendu.includes(m))) return false;
  return ecart(donne, attendu, motProche) <= Math.floor(attendu.length / 10);
}

export function estBonneReponse(e: Enigme, reponse: string): boolean {
  switch (e.genre) {
    case "choix":
      return reponse === e.solution;
    case "devinette":
      return estBonneDevinette(reponse, e.solution);
    case "ordre":
      return reponse === e.solution;
    case "verset":
      return estBonVerset(reponse, e.solution);
    case "trous": {
      if (estBonneMemorisation(reponse, e.solution, e.verset)) return true;
      const donnes = mots(reponse);
      const attendus = mots(e.solution);
      return donnes.length === attendus.length && attendus.every((a) => donnes.some((d) => motProche(d, a)));
    }
  }
}

// Une liste à ranger arrive en JSON.
function ordreLisible(reponse: string): string {
  try {
    const liste: unknown = JSON.parse(reponse);
    return Array.isArray(liste) ? liste.join(", ") : reponse;
  } catch {
    return reponse;
  }
}

function corriger(p: Partie, juste: boolean, vol: string | null, maintenant: number) {
  const e = p.enigme!;
  p.phase = "correction";
  p.correction = { juste, vol, reponses: p.reponses ?? [], reference: e.reference, lien: e.lien ?? null, solution: e.genre === "ordre" ? (JSON.parse(e.solution) as string[]).join(", ") : e.solution };
  p.echeance = maintenant + DELAI.correction;
}

export function repondre(p: Partie, id: string, reponse: string, maintenant: number) {
  if (p.phase !== "question" && p.phase !== "vol") refuser("Aucune question en cours.");
  const j = actif(p);
  const juste = estBonneReponse(p.enigme!, reponse);
  const noterReponse = (joueur: Joueur) => {
    const texte = p.enigme!.genre === "ordre" ? ordreLisible(reponse) : reponse;
    (p.reponses ??= []).push({ id: joueur.id, pseudo: joueur.pseudo, texte: texte.slice(0, 1500) });
  };
  if (p.phase === "vol") {
    const voleur = p.joueurs.find((x) => x.id === id);
    if (!voleur || voleur === j) refuser("Tu ne peux pas reprendre cette question.");
    if (p.tentes.includes(id)) refuser("Tu as déjà tenté.");
    p.tentes.push(id);
    noterReponse(voleur!);
    if (juste) {
      voleur!.case = Math.min(FIN, voleur!.case + 1);
      noter(p, `${voleur!.pseudo} reprend la question et avance d'une case.`);
      return corriger(p, false, voleur!.pseudo, maintenant);
    }
    if (p.tentes.length >= p.joueurs.length - 1) corriger(p, false, null, maintenant);
    return;
  }
  if (j.id !== id) refuser("Ce n'est pas ton tour.");
  noterReponse(j);
  noter(p, `${j.pseudo} ${juste ? "réussit" : "rate"} le défi.`);
  if (p.boss) {
    if (juste) p.boss.justes += 1;
    return corriger(p, juste, null, maintenant);
  }
  if (juste) return corriger(p, true, null, maintenant);
  p.phase = "vol";
  p.echeance = maintenant + DELAI.vol;
}

/** Après la correction : question suivante du Boss, victoire ou tour suivant. */
export function suite(p: Partie, maintenant: number) {
  if (p.phase !== "correction") return;
  const boss = p.boss;
  if (boss) {
    const rates = boss.rang + 1 - boss.justes;
    if (boss.justes >= 2) {
      p.phase = "fini";
      p.gagnant = actif(p).pseudo;
      p.echeance = null;
      noter(p, `${p.gagnant} remporte la partie !`);
      return;
    }
    if (rates < 2) {
      boss.rang += 1;
      return demander(p, "qcm", boss.themes[boss.rang]!);
    }
  }
  tourSuivant(p, maintenant);
}

/** Appelée quand un délai est dépassé, pour qu'un joueur absent ne bloque pas les autres. */
export function expirer(p: Partie, maintenant: number, hasard: () => number) {
  if (p.echeance === null || maintenant < p.echeance) return;
  if (p.phase === "lancer") {
    noter(p, `${actif(p).pseudo} n'a pas joué à temps.`);
    tourSuivant(p, maintenant);
  } else if (p.phase === "joker") {
    demander(p, DEFIS[Math.floor(hasard() * DEFIS.length)]!);
  } else if (p.phase === "question") {
    repondre(p, actif(p).id, "", maintenant);
  } else if (p.phase === "vol") {
    corriger(p, false, null, maintenant);
  } else if (p.phase === "correction") {
    suite(p, maintenant);
  }
}

/** Ce qu'un joueur a le droit de recevoir : jamais la solution avant la correction. */
export function vuePour(p: Partie, id: string, maintenant: number) {
  const e = p.enigme;
  const montrer = e && (p.phase === "question" || p.phase === "vol" || p.phase === "correction");
  return {
    code: p.code,
    moi: id,
    hote: p.hote,
    phase: p.phase,
    tour: p.tour,
    de: p.de,
    joueurs: p.joueurs,
    gagnant: p.gagnant,
    journal: p.journal,
    correction: p.phase === "correction" ? p.correction : null,
    boss: p.boss ? { rang: p.boss.rang, justes: p.boss.justes, theme: p.boss.themes[p.boss.rang]! } : null,
    defi: p.demande?.defi ?? null,
    enigme: montrer ? { genre: e.genre, enonce: e.enonce, choix: e.choix, indices: e.indices,
      // La référence d'un « Qui a dit ? » soufflerait la réponse : elle n'accompagne que le verset à trous.
      reference: e.genre === "trous" ? e.reference : null } : null,
    a_deja_tente: p.tentes.includes(id),
    restant_ms: p.echeance === null ? null : Math.max(0, p.echeance - maintenant),
  };
}
export type Vue = ReturnType<typeof vuePour>;
