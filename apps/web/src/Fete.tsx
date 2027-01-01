import { FETES, MESSAGE_FETE_MAX, type Fete, type FeteActive, type ReglageFete, type ReglagesFetes } from "@quiz/game";
import { useCallback, useEffect, useState, useRef, type CSSProperties, type FormEvent, type ReactNode, type RefObject } from "react";
import { dessinerVoeux } from "./carte-voeux";
import { api } from "./client";
import { Bouton, Carte, Champ, Erreur } from "./ui";
import "./fete.css";

type Active = FeteActive;

const NOMS: Record<Fete, string> = { aucun: "Aucun", "nouvel-an": "Nouvel An", paques: "Pâques", pentecote: "Pentecôte", noel: "Noël" };

// En décembre, on souhaite déjà l'année qui vient.
const anneeFetee = (date = new Date()) => date.getFullYear() + (date.getMonth() === 11 ? 1 : 0);

const QUIZ: Record<Active, string> = { "nouvel-an": "Quiz du Nouvel An", paques: "Quiz de Pâques", pentecote: "Quiz de Pentecôte", noel: "Quiz de Noël" };

// Versets : Louis Segond 1910, comme le reste de l'appli.
const TEXTES: Record<Active, { voeu: () => string; verset: string; reference: string }> = {
  "nouvel-an": { voeu: () => `Bonne année ${anneeFetee()}\u00a0!`, verset: "Voici, je vais faire une chose nouvelle", reference: "Ésaïe 43:19" },
  paques: { voeu: () => "Joyeuses Pâques\u00a0!", verset: "Il n’est point ici, mais il est ressuscité.", reference: "Luc 24:6" },
  pentecote: { voeu: () => "Joyeuse Pentecôte\u00a0!", verset: "Et ils furent tous remplis du Saint-Esprit", reference: "Actes 2:4" },
  noel: { voeu: () => "Joyeux Noël\u00a0!", verset: "Il vous est né un Sauveur, qui est le Christ, le Seigneur.", reference: "Luc 2:11" },
};

// La fête du jour et son annonce ; « apercu » la remplace sur cet appareil seulement.
export function useFete() {
  const [enLigne, setEnLigne] = useState<{ fete: Fete; message: string }>({ fete: "aucun", message: "" });
  const [apercu, setApercu] = useState<Fete | null>(null);
  const recharger = useCallback(() => api<{ fete: Fete; message: string }>("/theme").then(setEnLigne, () => {}), []);
  useEffect(() => void recharger(), [recharger]);
  const fete = apercu ?? enLigne.fete;
  const message = fete === enLigne.fete ? enLigne.message : "";
  useEffect(() => void (document.documentElement.dataset.fete = fete), [fete]);
  return { fete, message, enLigne: enLigne.fete, setApercu, recharger };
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

// Autour du vœu, dans la bannière et dans le message partagé.
const EMOJIS: Record<Active, { avant: string; apres: string; verset: string }> = {
  "nouvel-an": { avant: "🎉🎆", apres: "🥳✨", verset: "🌟" },
  paques: { avant: "🌅✝️", apres: "🌷🎉", verset: "🙌" },
  pentecote: { avant: "🔥🕊️", apres: "🙌✨", verset: "🔥" },
  noel: { avant: "🎄⭐", apres: "🎁✨", verset: "👶" },
};

// « v » : WhatsApp garde l'aperçu d'un lien déjà envoyé ; augmenter ce numéro quand les images changent.
// Une page par fête (public/voeux) dont l'aperçu est l'image des vœux : WhatsApp l'affiche avec un lien à toucher.
const pageVoeux = (fete: Active) => `${window.location.origin}/voeux/${fete}?v=2`;

// « api.whatsapp.com » et non « wa.me », qui peut abîmer les émojis.
const lienWhatsApp = (fete: Active) => {
  const { avant, apres } = EMOJIS[fete];
  return `https://api.whatsapp.com/send?text=${encodeURIComponent(`${avant} *${TEXTES[fete].voeu()}* ${apres}\n${pageVoeux(fete)}`)}`;
};

// Le partage passe par le menu du téléphone : l'appli n'y envoie aucun numéro ni aucune donnée d'elle-même.
function PartageVoeux({ fete, banniere }: { fete: Active; banniere: RefObject<HTMLDivElement | null> }) {
  const [image, setImage] = useState<File | null>(null);
  const [note, setNote] = useState("");

  // L'image est prête avant le clic : Safari refuse d'ouvrir le partage après une attente.
  useEffect(() => {
    let perimee = false;
    setImage(null);
    setNote("");
    const { voeu, verset, reference } = TEXTES[fete];
    const emojis = `${EMOJIS[fete].avant} ${EMOJIS[fete].apres}`;
    // Une image d'attente : les couleurs du thème sont posées par la page juste après la bannière.
    requestAnimationFrame(() => {
      if (perimee || !banniere.current) return;
      void dessinerVoeux(banniere.current, { emojis, voeu: voeu(), verset, reference }).then(
        (fichier) => !perimee && setImage(fichier),
        () => !perimee && setNote("Image impossible à créer sur cet appareil."),
      );
    });
    return () => void (perimee = true);
  }, [fete, banniere]);

  async function partager() {
    if (!image) return;
    setNote("");
    if (navigator.canShare?.({ files: [image] })) {
      // « AbortError » : la personne a refermé le menu, il n'y a rien à signaler.
      await navigator.share({ files: [image], text: `🎮 Viens jouer au Quiz biblique :\n${pageVoeux(fete)}` }).catch((e: Error) => e.name === "AbortError" || enregistrer(image));
    } else enregistrer(image);
  }
  // Sans partage de fichiers (certains ordinateurs) : l'image est téléchargée, à joindre soi-même.
  function enregistrer(fichier: File) {
    const lien = document.createElement("a");
    lien.href = URL.createObjectURL(fichier);
    lien.download = fichier.name;
    lien.click();
    setTimeout(() => URL.revokeObjectURL(lien.href), 10_000);
    setNote("Image enregistrée : ajoute-la dans ta conversation WhatsApp.");
  }

  return (
    <>
      <a href={lienWhatsApp(fete)} target="_blank" rel="noreferrer" className="block rounded-xl bg-[#25d366] px-4 py-3 font-bold text-encre transition hover:brightness-110 active:scale-[.985]">
        💬 Envoyer les vœux sur WhatsApp
      </a>
      <button onClick={() => void partager()} disabled={!image} className="block w-full text-sm text-or underline disabled:opacity-60">
        🖼️ Partager ou enregistrer l'image
      </button>
      {note && <p role="status" className="text-sm">{note}</p>}
    </>
  );
}

// « jouer » n'est fourni qu'à un joueur connecté.
export function BanniereFete({ fete, message, jouer }: { fete: Fete; message: string; jouer?: () => Promise<void> }) {
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const banniere = useRef<HTMLDivElement>(null);
  if (fete === "aucun") return null;
  const { voeu, verset, reference } = TEXTES[fete];
  async function lancer() {
    setErreur("");
    setOccupe(true);
    await jouer!().catch((e: Error) => setErreur(e.message));
    setOccupe(false);
  }
  return (
    <div key={fete} ref={banniere} className="banniere mx-auto max-w-xl space-y-3 rounded-2xl border-2 p-4 text-center">
      <p aria-hidden className="text-2xl">{EMOJIS[fete].avant} {EMOJIS[fete].apres}</p>
      <svg aria-hidden viewBox="0 0 64 64" className="dessin mx-auto h-14 w-14">{DESSINS[fete]}</svg>
      <p className="voeu text-3xl font-black leading-tight">{voeu()}</p>
      <p className="text-sm text-creme">« {verset} » <span className="whitespace-nowrap font-bold text-or-clair">📖 {reference}</span></p>
      {message && <p className="whitespace-pre-line break-words rounded-xl bg-case px-3 py-2 text-sm font-semibold">📣 {message}</p>}
      <Erreur message={erreur} />
      {jouer && <Bouton disabled={occupe} onClick={() => void lancer()}>{QUIZ[fete]} →</Bouton>}
      <PartageVoeux fete={fete} banniere={banniere} />
    </div>
  );
}

// Très bon score : feux d'artifice et pluie d'étoiles, une fois.
export const Recompense = () => (
  <div aria-hidden className="decor entree z-50">
    {Array.from({ length: 40 }, (_, i) => (
      <span
        key={i}
        className="grain grain-etoile"
        style={{
          left: `${hasard(i, 6) * 100}%`,
          "--couleur": COULEURS["nouvel-an"][i % 5],
          "--taille": `${10 + hasard(i, 7) * 12}px`,
          "--duree": `${2.5 + hasard(i, 8) * 2}s`,
          "--retard": `${hasard(i, 9) * 1.5}s`,
          "--derive": `${(hasard(i, 10) - 0.5) * 120}px`,
        } as CSSProperties}
      />
    ))}
    <FeuxArtifice />
  </div>
);

interface EtatFetes { manuel: Fete; programme: Active | null; actif: Fete; reglages: ReglagesFetes }

const jourFr = (jour: string) => jour.split("-").reverse().join("/");

// L'annonce et les dates d'une fête. « key » : les champs repartent des valeurs enregistrées quand on change de fête.
function ReglagesDUneFete({ fete, reglage, enregistrer }: { fete: Active; reglage?: ReglageFete; enregistrer: (r: ReglageFete) => Promise<boolean> }) {
  const [message, setMessage] = useState(reglage?.message ?? "");
  const [debut, setDebut] = useState(reglage?.debut ?? "");
  const [fin, setFin] = useState(reglage?.fin ?? "");
  const [fait, setFait] = useState(false);
  const noter = (ecrire: (v: string) => void) => (e: { target: { value: string } }) => (setFait(false), ecrire(e.target.value));

  async function envoyer(e: FormEvent) {
    e.preventDefault();
    setFait(await enregistrer({ message, debut: debut || null, fin: fin || null }));
  }

  return (
    <form onSubmit={envoyer} className="space-y-3 border-t border-white/10 pt-3">
      <h3 className="font-bold">Annonce et dates : {NOMS[fete]}</h3>
      <Champ etiquette="Annonce sous le vœu (facultative)" value={message} onChange={noter(setMessage)} maxLength={MESSAGE_FETE_MAX} />
      <div className="grid grid-cols-2 gap-2">
        <Champ etiquette="Du" type="date" value={debut} onChange={noter(setDebut)} />
        <Champ etiquette="Au (inclus)" type="date" value={fin} min={debut} onChange={noter(setFin)} />
      </div>
      <p className="text-xs text-doux">Avec des dates, le thème s'allume et s'éteint tout seul (heure de Paris).</p>
      <div className="flex gap-2">
        {(debut || fin) && (
          <Bouton type="button" secondaire onClick={() => (setFait(false), setDebut(""), setFin(""))}>Effacer les dates</Bouton>
        )}
        <Bouton>{fait ? "Enregistré ✓" : "Enregistrer"}</Bouton>
      </div>
    </form>
  );
}

// Dans /admin : toucher un thème le montre ici seulement ; le bouton l'active pour tout le monde.
export function ChoixFete({ theme }: { theme: ReturnType<typeof useFete> }) {
  const [etat, setEtat] = useState<EtatFetes | null>(null);
  const [erreur, setErreur] = useState("");
  const { fete, enLigne, setApercu, recharger } = theme;

  const charger = useCallback(() => api<EtatFetes>("/admin/theme").then(setEtat, (e: Error) => setErreur(e.message)), []);
  useEffect(() => void charger(), [charger]);
  // En quittant la page, l'aperçu s'oublie.
  useEffect(() => () => setApercu(null), [setApercu]);

  async function envoyer(chemin: string, corps: unknown) {
    setErreur("");
    try {
      await api(chemin, { method: "PUT", body: JSON.stringify(corps) });
      await Promise.all([charger(), recharger()]);
      return true;
    } catch (e) {
      setErreur((e as Error).message);
      return false;
    }
  }

  const programmees = FETES.flatMap((f) => {
    const r = f !== "aucun" && etat?.reglages[f];
    return r && r.debut && r.fin ? [`${NOMS[f]} du ${jourFr(r.debut)} au ${jourFr(r.fin)}`] : [];
  });

  return (
    <Carte titre="Thème de fête">
      <p className="text-sm text-doux">
        Affiché en ce moment : <strong className="text-or-clair">{NOMS[enLigne]}</strong>
        {etat?.programme && " (programmé)"}
      </p>
      {programmees.length > 0 && <p className="text-sm text-doux">Programmé : {programmees.join(" · ")}</p>}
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
      {etat && fete !== etat.manuel && !(etat.programme && fete === enLigne) && (
        <>
          {fete !== enLigne && <p role="status" className="text-sm">Aperçu : toi seul le vois pour l'instant.</p>}
          {etat.programme && <p className="text-sm">La programmation passe avant ce choix : pour l'arrêter maintenant, efface ses dates.</p>}
          <Bouton onClick={() => void envoyer("/admin/theme", { fete }).then((ok) => ok && setApercu(null))}>
            {fete === "aucun" ? "Retirer le thème pour tout le monde" : `Activer « ${NOMS[fete]} » pour tout le monde`}
          </Bouton>
        </>
      )}
      {etat && fete !== "aucun" && (
        <ReglagesDUneFete key={fete} fete={fete} reglage={etat.reglages[fete]} enregistrer={(r) => envoyer(`/admin/theme/${fete}`, r)} />
      )}
    </Carte>
  );
}
