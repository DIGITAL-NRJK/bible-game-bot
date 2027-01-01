import { calculerPoints } from "./points";
import { estBonneDevinette, estBonneMemorisation } from "./reponses";

/** Formats corrigés par le quiz solo et les défis. */
export const TYPES_QUIZ = ["qcm", "qui_suis_je", "memorisation"] as const;
export type TypeQuiz = (typeof TYPES_QUIZ)[number];

export const NB_QUESTIONS = 10;
/** Marge laissée au réseau avant de considérer une réponse hors délai. */
export const MARGE_MS = 2000;

export interface Question {
  type_jeu: TypeQuiz;
  contenu: string;
  options: string[];
  reponse_correcte: string;
  reference_biblique: string | null;
  difficulte: number;
}

// Les réponses tapées prennent plus de temps que les choix à toucher.
export const dureeMs = (type: TypeQuiz) => (type === "qcm" ? 20_000 : 40_000);

/** Ce que le joueur a le droit de voir avant de répondre : jamais la réponse. */
export function presenter(q: Question, hasard: () => number = Math.random) {
  if (q.type_jeu === "qcm") {
    const choix = [...q.options];
    for (let i = choix.length - 1; i > 0; i--) {
      const j = Math.floor(hasard() * (i + 1));
      [choix[i], choix[j]] = [choix[j]!, choix[i]!];
    }
    return { type: q.type_jeu, enonce: q.contenu, choix };
  }
  // Pour la mémorisation, « contenu » est le verset complet : on n'envoie que le verset à trous.
  if (q.type_jeu === "memorisation") {
    return { type: q.type_jeu, enonce: q.options[0] ?? "", reference: q.reference_biblique };
  }
  return { type: q.type_jeu, enonce: "Qui suis-je ?", indices: q.options };
}

export function corriger(q: Question, reponse: string): boolean {
  if (q.type_jeu === "qcm") return reponse === q.reponse_correcte;
  if (q.type_jeu === "memorisation") return estBonneMemorisation(reponse, q.reponse_correcte, q.contenu);
  return estBonneDevinette(reponse, q.reponse_correcte);
}

export const bonneReponse = (q: Question) =>
  q.type_jeu === "memorisation" ? q.reponse_correcte.split(",").map((m) => m.trim()).join(", ") : q.reponse_correcte;

// Même barème que le bot ; les réponses tapées disposent du double de temps.
export const pointsPour = (q: Question, tempsMs: number) =>
  calculerPoints(q.type_jeu === "qcm" ? tempsMs : tempsMs / 2, q.difficulte);
