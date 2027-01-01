import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./client";
import { Comparaison } from "./Comparaison";
import { Recompense } from "./Fete";
import { LirePassage } from "./Passage";
import { aDesTrous, Trous } from "./Trous";
import { Bouton, Carte, Champ, Erreur } from "./ui";

interface Question {
  type: "qcm" | "qui_suis_je" | "memorisation";
  enonce: string;
  choix?: string[];
  indices?: string[];
  reference?: string | null;
}
type Etat =
  | { fini: false; position: number; total: number; restant_ms: number; question: Question }
  | { fini: true; points: number; bonnes: number; total: number };
// Les champs remplis, qu'il y en ait un ou plusieurs (versets à trous).
const saisie = (formulaire: HTMLFormElement) => [...new FormData(formulaire).values()].filter(Boolean).join(", ");

interface Correction {
  juste: boolean;
  a_temps: boolean;
  points: number;
  bonne_reponse: string;
  reference: string | null;
  contexte: string | null;
  lien: string | null;
  fini: boolean;
}

export function Partie({ id, tirage, quitter }: { id: string; tirage?: string; quitter: () => void }) {
  const [etat, setEtat] = useState<Etat | null>(null);
  const [correction, setCorrection] = useState<Correction | null>(null);
  const [secondes, setSecondes] = useState(0);
  const [indices, setIndices] = useState(1);
  const [erreur, setErreur] = useState("");
  const [donnee, setDonnee] = useState("");
  const envoi = useRef(false);
  const formulaire = useRef<HTMLFormElement>(null);

  const suivante = useCallback(async () => {
    setErreur("");
    try {
      const recu = await api<Etat>(`/jeu/parties/${id}/question`, { method: "POST" });
      setCorrection(null);
      setIndices(1);
      envoi.current = false;
      if (!recu.fini) setSecondes(Math.ceil(recu.restant_ms / 1000));
      setEtat(recu);
    } catch (e) {
      setErreur((e as Error).message);
    }
  }, [id]);
  useEffect(() => void suivante(), [suivante]);

  const repondre = useCallback(
    async (reponse: string) => {
      if (!etat || etat.fini || envoi.current) return;
      envoi.current = true;
      setDonnee(reponse);
      setErreur("");
      try {
        setCorrection(await api<Correction>(`/jeu/parties/${id}/reponse`, { method: "POST", body: JSON.stringify({ position: etat.position, reponse }) }));
      } catch (e) {
        envoi.current = false;
        setErreur((e as Error).message);
      }
    },
    [etat, id],
  );

  // Le chrono affiché n'est qu'indicatif : c'est le serveur qui mesure le temps.
  useEffect(() => {
    if (!etat || etat.fini || correction) return;
    // À zéro, ce qui est déjà écrit est envoyé : oublier « Valider » ne fait pas perdre la réponse.
    if (secondes <= 0) return void repondre(formulaire.current ? saisie(formulaire.current) : "");
    const minuterie = setTimeout(() => {
      setSecondes((s) => s - 1);
      if (secondes % 8 === 0) setIndices((n) => n + 1);
    }, 1000);
    return () => clearTimeout(minuterie);
  }, [etat, correction, secondes, repondre]);

  if (!etat) {
    return (
      <Carte titre="Quiz">
        <Erreur message={erreur} />
        {erreur ? <Bouton onClick={quitter}>Retour</Bouton> : <p>Chargement…</p>}
      </Carte>
    );
  }
  if (etat.fini) {
    // Très bon score : au moins 8 sur 10, sur une partie d'au moins 5 questions.
    const bravo = etat.total >= 5 && etat.bonnes / etat.total >= 0.8;
    return (
      <Carte titre="Partie terminée">
        {bravo && <Recompense />}
        {bravo && <p role="status" className="text-center text-lg font-bold text-or-clair">Excellent score !</p>}
        <p className="text-center text-6xl" aria-hidden>🏆</p>
        <p className="text-center text-4xl font-extrabold text-or">{etat.points} points</p>
        <p className="text-center text-sm">{etat.bonnes} bonnes réponses sur {etat.total}</p>
        <Bouton onClick={quitter}>Continuer</Bouton>
      </Carte>
    );
  }

  const q = etat.question;
  const aTrous = q.type === "memorisation" && aDesTrous(q.enonce);
  function taper(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void repondre(saisie(e.currentTarget));
  }

  return (
    <Carte titre={`Question ${etat.position + 1} sur ${etat.total}`}>
      {tirage && <p className="text-sm font-bold text-or-clair">🎲 {tirage}</p>}
      <div aria-hidden className="h-1.5 overflow-hidden rounded-full bg-[#33415a]">
        <div className="h-full bg-or transition-all" style={{ width: `${((etat.position + (correction ? 1 : 0)) / etat.total) * 100}%` }} />
      </div>
      {!correction && <p className="text-right text-sm font-bold text-or" aria-live="off">⏱ {secondes} s</p>}
      {q.type === "memorisation" && <p className="text-sm text-doux">{q.reference} : complète le verset.</p>}
      {(!aTrous || correction) && <p className="text-xl font-bold leading-snug">{q.enonce}</p>}
      {q.indices && (
        <ul className="list-disc space-y-1 pl-5 text-sm">
          {q.indices.slice(0, indices).map((indice) => <li key={indice}>{indice}</li>)}
        </ul>
      )}
      <Erreur message={erreur} />
      {correction ? (
        <div className="space-y-2" role="status">
          {correction.juste ? (
            <p className="rounded-xl border border-emerald-400/50 bg-emerald-950/60 p-3 font-semibold text-emerald-100">
              Bravo ! +{correction.points} points. Réponse : {correction.bonne_reponse}
            </p>
          ) : (
            <>
              <p className="font-bold">{correction.a_temps && donnee ? "Raté." : "Temps écoulé."}</p>
              <Comparaison donnees={[{ qui: "Ta réponse", texte: donnee }]} bonne={correction.bonne_reponse} />
            </>
          )}
          {correction.reference && <p className="text-sm">📖 {correction.reference}</p>}
          {correction.contexte && <p className="text-sm">{correction.contexte}</p>}
          <LirePassage reference={correction.reference} />
          {correction.lien?.startsWith("https://www.gotquestions.org/") && (
            <a href={correction.lien} target="_blank" rel="noreferrer" className="block text-sm text-or underline">Pour aller plus loin (GotQuestions)</a>
          )}
          <Bouton onClick={() => void suivante()}>{correction.fini ? "Voir le résultat" : "Question suivante"}</Bouton>
        </div>
      ) : q.choix ? (
        q.choix.map((choix) => (
          <button
            key={`${etat.position}-${choix}`}
            onClick={() => void repondre(choix)}
            className="block w-full rounded-xl border border-bord bg-case px-3 py-3 text-left transition hover:border-or active:scale-[.985]"
          >
            {choix}
          </button>
        ))
      ) : (
        <form key={etat.position} ref={formulaire} onSubmit={taper} className="space-y-3">
          {aTrous ? <Trous enonce={q.enonce} autoFocus /> : <Champ etiquette="Ta réponse" name="reponse" required autoComplete="off" autoFocus maxLength={500} />}
          <Bouton>Valider</Bouton>
        </form>
      )}
      <button onClick={quitter} className="mx-auto block text-sm underline">Quitter la partie</button>
    </Carte>
  );
}
