import { FETES, type Fete } from "@quiz/game";
import { useCallback, useEffect, useState, type CSSProperties, type ReactNode } from "react";
import { api } from "./client";
import { Bouton, Carte, Erreur } from "./ui";
import "./fete.css";

type Active = Exclude<Fete, "aucun">;

const NOMS: Record<Fete, string> = { aucun: "Aucun", "nouvel-an": "Nouvel An", paques: "Pâques", pentecote: "Pentecôte", noel: "Noël" };

// En décembre, on souhaite déjà l'année qui vient.
const anneeFetee = (date = new Date()) => date.getFullYear() + (date.getMonth() === 11 ? 1 : 0);

// Versets : Louis Segond 1910, comme le reste de l'appli.
const TEXTES: Record<Active, { voeu: () => string; verset: string; reference: string }> = {
  "nouvel-an": { voeu: () => `Bonne année ${anneeFetee()}\u00a0!`, verset: "Voici, je vais faire une chose nouvelle", reference: "Ésaïe 43:19" },
  paques: { voeu: () => "Joyeuses Pâques\u00a0!", verset: "Il n’est point ici, mais il est ressuscité.", reference: "Luc 24:6" },
  pentecote: { voeu: () => "Joyeuse Pentecôte\u00a0!", verset: "Et ils furent tous remplis du Saint-Esprit", reference: "Actes 2:4" },
  noel: { voeu: () => "Joyeux Noël\u00a0!", verset: "Il vous est né un Sauveur, qui est le Christ, le Seigneur.", reference: "Luc 2:11" },
};

// Le thème choisi par les responsables ; « apercu » le remplace sur cet appareil seulement.
export function useFete() {
  const [enLigne, setEnLigne] = useState<Fete>("aucun");
  const [apercu, setApercu] = useState<Fete | null>(null);
  useEffect(() => void api<{ fete: Fete }>("/theme").then((r) => setEnLigne(r.fete), () => {}), []);
  const fete = apercu ?? enLigne;
  useEffect(() => void (document.documentElement.dataset.fete = fete), [fete]);
  const activer = useCallback(async (choix: Fete) => {
    await api("/admin/theme", { method: "PUT", body: JSON.stringify({ fete: choix }) });
    setEnLigne(choix);
    setApercu(null);
  }, []);
  return { fete, enLigne, setApercu, activer };
}

// Hasard reproductible : le même décor à chaque affichage.
const hasard = (i: number, sel: number) => {
  const x = Math.sin(i * 12.9898 + sel * 78.233) * 43758.5453;
  return x - Math.floor(x);
};

const COULEURS: Record<Active, string[]> = {
  "nouvel-an": ["#f5c344", "#ffe08b", "#ff7a90", "#6fd3ff", "#b794ff"],
  paques: ["#ffd1dc", "#fff4e3", "#ffe08b", "#c8f0b4"],
  pentecote: ["#ffb347", "#ff7b39", "#ffe08b", "#e8452c"],
  noel: ["#ffffff", "#dcecff", "#fff4e3"],
};

const Particules = ({ fete, nombre }: { fete: Active; nombre: number }) => (
  <>
    {Array.from({ length: nombre }, (_, i) => (
      <span
        key={i}
        className={`grain grain-${fete}`}
        style={{
          left: `${hasard(i, 1) * 100}%`,
          "--couleur": COULEURS[fete][i % COULEURS[fete].length],
          "--taille": `${6 + hasard(i, 2) * 8}px`,
          "--duree": `${7 + hasard(i, 3) * 8}s`,
          "--retard": `${-hasard(i, 4) * 15}s`,
          "--derive": `${(hasard(i, 5) - 0.5) * 140}px`,
        } as CSSProperties}
      />
    ))}
  </>
);

const FeuxArtifice = () => (
  <>
    {[[18, 22, 0], [80, 16, 0.7], [52, 34, 1.4], [30, 60, 2.1], [72, 52, 2.6]].map(([x, y, retard], i) => (
      <span key={i} className="bouquet" style={{ left: `${x}%`, top: `${y}%`, "--couleur": COULEURS["nouvel-an"][i], "--retard": `${retard}s` } as CSSProperties}>
        {Array.from({ length: 16 }, (_, rayon) => <i key={rayon} style={{ "--angle": `${rayon * 22.5}deg` } as CSSProperties} />)}
      </span>
    ))}
  </>
);

const dejaVu = (fete: Fete) => sessionStorage.getItem("fete-vue") === fete;

// Décor de fond en continu, et une entrée en scène une fois par visite.
export function DecorFete({ fete }: { fete: Fete }) {
  const [entree, setEntree] = useState(false);
  useEffect(() => {
    if (fete === "aucun" || dejaVu(fete)) return setEntree(false);
    setEntree(true);
    const fin = setTimeout(() => {
      sessionStorage.setItem("fete-vue", fete);
      setEntree(false);
    }, 5000);
    return () => clearTimeout(fin);
  }, [fete]);

  if (fete === "aucun") return null;
  return (
    <>
      <div aria-hidden key={fete} className="decor -z-10"><Particules fete={fete} nombre={28} /></div>
      {entree && (
        <div aria-hidden key={`entree-${fete}`} className="decor entree z-50">
          <Particules fete={fete} nombre={50} />
          {fete === "nouvel-an" && <FeuxArtifice />}
        </div>
      )}
    </>
  );
}

const DESSINS: Record<Active, ReactNode> = {
  // Fusées et éclats
  "nouvel-an": (
    <g stroke="#f5c344" strokeWidth="3" strokeLinecap="round" fill="none">
      <path d="M32 8v10M32 46v10M8 32h10M46 32h10M15 15l7 7M42 42l7 7M49 15l-7 7M22 42l-7 7" />
      <circle cx="32" cy="32" r="5" fill="#ffe08b" stroke="none" />
      <circle cx="52" cy="6" r="2.5" fill="#ff7a90" stroke="none" />
      <circle cx="10" cy="55" r="2.5" fill="#6fd3ff" stroke="none" />
    </g>
  ),
  // Tombeau ouvert au lever du jour
  paques: (
    <g>
      <circle cx="32" cy="34" r="20" fill="#ffe08b" opacity=".25" />
      <path d="M6 56c4-26 16-38 27-38s22 14 25 38z" fill="#6b5f73" />
      <path d="M22 56V42c0-7 5-12 11-12s11 5 11 12v14z" fill="#ffe08b" />
      <circle cx="51" cy="47" r="9" fill="#8d8196" />
    </g>
  ),
  // Langue de feu
  pentecote: (
    <g>
      <path d="M32 4c3 12 18 18 18 36a18 18 0 0 1-36 0c0-8 4-13 8-17 0 6 3 8 5 9-2-10 1-20 5-28z" fill="#ff7b39" />
      <path d="M33 28c2 7 10 10 10 19a11 11 0 0 1-22 0c0-7 7-10 12-19z" fill="#ffe08b" />
    </g>
  ),
  // Étoile au-dessus de la crèche
  noel: (
    <g>
      <path d="M32 2l4 14 13 4-13 4-4 16-4-16-13-4 13-4z" fill="#ffe08b" />
      <path d="M10 58V46l22-12 22 12v12" stroke="#c99a5b" strokeWidth="3" fill="none" strokeLinejoin="round" />
      <path d="M22 50h20l-4 8H26z" fill="#c99a5b" />
    </g>
  ),
};

export function BanniereFete({ fete }: { fete: Fete }) {
  if (fete === "aucun") return null;
  const { voeu, verset, reference } = TEXTES[fete];
  return (
    <div key={fete} className="banniere mx-auto flex max-w-xl items-center gap-4 rounded-2xl border border-or/60 bg-panneau/90 p-4">
      <svg aria-hidden viewBox="0 0 64 64" className="dessin h-14 w-14 shrink-0">{DESSINS[fete]}</svg>
      <div>
        <p className="voeu text-2xl font-black leading-tight">{voeu()}</p>
        <p className="text-sm text-doux">« {verset} » <span className="whitespace-nowrap">{reference}</span></p>
      </div>
    </div>
  );
}

// Dans /admin : toucher un thème le montre ici seulement ; le bouton l'active pour tout le monde.
export function ChoixFete({ theme }: { theme: ReturnType<typeof useFete> }) {
  const [erreur, setErreur] = useState("");
  const { fete, enLigne, setApercu, activer } = theme;
  // En quittant la page, l'aperçu s'oublie.
  useEffect(() => () => setApercu(null), [setApercu]);
  return (
    <Carte titre="Thème de fête">
      <p className="text-sm text-doux">Actif pour tout le monde : <strong className="text-or-clair">{NOMS[enLigne]}</strong></p>
      <div className="flex flex-wrap gap-2">
        {FETES.map((choix) => (
          <button
            key={choix}
            onClick={() => setApercu(choix)}
            aria-pressed={choix === fete}
            className={`rounded-full border px-4 py-2 text-sm font-bold ${choix === fete ? "border-or bg-or text-encre" : "border-bord bg-case text-creme"}`}
          >
            {NOMS[choix]}
          </button>
        ))}
      </div>
      <Erreur message={erreur} />
      {fete !== enLigne && (
        <>
          <p role="status" className="text-sm">Aperçu : toi seul le vois pour l'instant.</p>
          <Bouton onClick={() => void activer(fete).then(() => setErreur(""), (e: Error) => setErreur(e.message))}>
            {fete === "aucun" ? "Retirer le thème pour tout le monde" : `Activer « ${NOMS[fete]} » pour tout le monde`}
          </Bouton>
        </>
      )}
    </Carte>
  );
}
