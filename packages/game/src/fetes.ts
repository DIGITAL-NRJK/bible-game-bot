// Thèmes de fête activables depuis l'espace responsable.
export const FETES = ["aucun", "nouvel-an", "paques", "pentecote", "noel"] as const;
export type Fete = (typeof FETES)[number];
export type FeteActive = Exclude<Fete, "aucun">;
export const estFete = (v: unknown): v is Fete => FETES.includes(v as Fete);
export const estFeteActive = (v: unknown): v is FeteActive => estFete(v) && v !== "aucun";

export const MESSAGE_FETE_MAX = 140;

/** Réglages d'une fête : une annonce libre, et des dates (AAAA-MM-JJ, toutes deux ou aucune) pour qu'elle s'allume seule. */
export interface ReglageFete {
  message: string;
  debut: string | null;
  fin: string | null;
}
export type ReglagesFetes = Partial<Record<FeteActive, ReglageFete>>;

export const estJour = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v);

/** La fête programmée ce jour-là, bornes comprises. */
export const feteProgrammee = (reglages: ReglagesFetes, jour: string) =>
  FETES.filter(estFeteActive).find((f) => {
    const r = reglages[f];
    return r?.debut && r.fin && r.debut <= jour && jour <= r.fin;
  });

/** Une autre fête déjà programmée sur une partie de la même période. */
export const feteEnConflit = (reglages: ReglagesFetes, fete: FeteActive, debut: string, fin: string) =>
  FETES.filter(estFeteActive).find((f) => {
    const r = reglages[f];
    return f !== fete && r?.debut && r.fin && r.debut <= fin && debut <= r.fin;
  });

// Le quiz de chaque fête reprend les questions publiées dont la référence tombe dans ces passages.
// Expressions lues par PostgreSQL : le numéro de chapitre doit être entier (« 2 » ne prend pas « 20 »).
export const PASSAGES_FETE: Record<FeteActive, string> = {
  // Commencements et choses nouvelles.
  "nouvel-an": "^(Genèse [12]|Ecclésiaste 3|Ésaïe 43|Lamentations 3|2 Corinthiens 5|Apocalypse 2[12])([^0-9]|$)",
  paques: "^(Matthieu 2[678]|Marc 1[456]|Luc 2[234]|Jean (18|19|20|21))([^0-9]|$)",
  pentecote: "^(Actes [12]|Joël 2)([^0-9]|$)",
  noel: "^(Matthieu [12]|Luc [12])([^0-9]|$)",
};
