// Points dégressifs selon la vitesse (mêmes barèmes que le bot Telegram).
export function calculerPoints(tempsMs: number, difficulte = 1): number {
  const base = difficulte * 20;
  const part = tempsMs < 3000 ? 1 : tempsMs < 5000 ? 0.8 : tempsMs < 10000 ? 0.6 : tempsMs < 15000 ? 0.4 : 0.2;
  return Math.ceil(base * part);
}

const TITRES: [number, string][] = [
  [10000, "👑 Patriarche"], [5000, "✝️ Apôtre"], [2500, "🔥 Prophète"],
  [1000, "⚔️ Sacrificateur"], [500, "🕊️ Lévite"], [100, "📖 Disciple"], [0, "🌱 Novice"],
];

export function titrePour(points: number): string {
  return (TITRES.find(([seuil]) => points >= seuil) ?? TITRES[TITRES.length - 1]!)[1];
}
