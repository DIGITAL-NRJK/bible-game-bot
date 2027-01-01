/** La réponse donnée et la bonne, l'une sous l'autre et aussi lisibles l'une que l'autre. */
export function Comparaison({ donnees, bonne }: { donnees: { qui: string; texte: string; juste?: boolean }[]; bonne: string }) {
  const lignes = [...donnees, { qui: "Bonne réponse", texte: bonne, juste: true }];
  return (
    <dl className="space-y-2">
      {lignes.map(({ qui, texte, juste }, i) => (
        <div key={i} className={`rounded-xl border px-3 py-2 ${juste ? "border-emerald-400/50 bg-emerald-950/60 text-emerald-100" : "border-red-400/50 bg-red-950/60 text-red-100"}`}>
          <dt className="text-xs font-semibold uppercase tracking-wide opacity-80">{qui}</dt>
          <dd className="text-lg font-bold break-words">{texte.trim() || "Aucune"}</dd>
        </div>
      ))}
    </dl>
  );
}
