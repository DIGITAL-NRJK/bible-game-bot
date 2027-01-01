import { lireReference, type Passage as Reference } from "@quiz/game";
import { useEffect, useRef, useState } from "react";

// Texte Louis Segond 1910 (domaine public), un fichier par livre, servi par le site lui-même.
function Fenetre({ passage, fermer }: { passage: Reference; fermer: () => void }) {
  const [livre, setLivre] = useState<string[][] | null>(null);
  const [chapitre, setChapitre] = useState(passage.chapitre);
  const [erreur, setErreur] = useState(false);
  const fenetre = useRef<HTMLDialogElement>(null);
  const cite = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (!fenetre.current?.open) fenetre.current?.showModal();
    fetch(`/bible/${passage.code}.json`)
      .then((r) => r.json() as Promise<string[][]>)
      .then(setLivre, () => setErreur(true));
  }, [passage.code]);
  // Les accolades comptent : certains navigateurs renvoient une promesse, que React prendrait pour un nettoyage.
  useEffect(() => {
    cite.current?.scrollIntoView({ block: "center" });
  }, [livre, chapitre]);

  const titre = `${passage.code === "PSA" ? "Psaume" : passage.livre} ${chapitre}`;
  const versets = livre?.[chapitre - 1];
  const surligne = (n: number) => chapitre === passage.chapitre && passage.debut !== undefined && n >= passage.debut && n <= passage.fin!;
  const tourner = "rounded-lg border border-bord bg-case px-3 py-2 disabled:opacity-40";

  return (
    <dialog
      ref={fenetre}
      onClose={fermer}
      onClick={(e) => e.target === e.currentTarget && e.currentTarget.close()}
      aria-label={titre}
      className="m-auto mb-0 w-full max-w-xl rounded-t-2xl border border-bord bg-panneau p-0 text-creme backdrop:bg-black/70 sm:mb-auto sm:rounded-2xl"
    >
      <div className="flex max-h-[80vh] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-bord p-4">
          <h2 className="text-lg font-bold">📖 {titre}</h2>
          <button onClick={() => fenetre.current?.close()} className="rounded-lg bg-or px-3 py-1.5 font-bold text-encre">Fermer</button>
        </div>
        <div className="overflow-y-auto p-4">
          {erreur && <p role="alert">Le texte n'a pas pu être chargé. Vérifie ta connexion.</p>}
          {!erreur && !livre && <p>Chargement…</p>}
          {livre && !versets && <p>Ce chapitre est introuvable.</p>}
          {versets?.map((texte, i) => (
            <p
              key={i}
              ref={surligne(i + 1) && i + 1 === passage.debut ? cite : undefined}
              className={`rounded-lg px-2 py-1 leading-relaxed ${surligne(i + 1) ? "bg-or/20 font-semibold" : ""}`}
            >
              <sup className="mr-1 text-or">{i + 1}</sup>
              {texte}
            </p>
          ))}
        </div>
        <div className="flex items-center justify-between gap-2 border-t border-bord p-3 text-sm">
          <button className={tourner} disabled={chapitre <= 1} onClick={() => setChapitre(chapitre - 1)}>← Chapitre</button>
          <span className="text-xs text-doux">Louis Segond 1910</span>
          <button className={tourner} disabled={!livre || chapitre >= livre.length} onClick={() => setChapitre(chapitre + 1)}>Chapitre →</button>
        </div>
      </div>
    </dialog>
  );
}

/** Le bouton « Lire le passage ». La fenêtre reste ouverte même si l'écran passe à la suite entre-temps. */
export function LirePassage({ reference }: { reference: string | null | undefined }) {
  const [ouvert, setOuvert] = useState<Reference | null>(null);
  const passage = lireReference(reference);
  return (
    <>
      {passage && (
        <button onClick={() => setOuvert(passage)} className="block text-sm text-or underline">Lire le passage</button>
      )}
      {ouvert && <Fenetre passage={ouvert} fermer={() => setOuvert(null)} />}
    </>
  );
}
