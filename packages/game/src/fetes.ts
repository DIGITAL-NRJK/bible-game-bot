// Thèmes de fête activables depuis l'espace responsable.
export const FETES = ["aucun", "nouvel-an", "paques", "pentecote", "noel"] as const;
export type Fete = (typeof FETES)[number];
export const estFete = (v: unknown): v is Fete => FETES.includes(v as Fete);
