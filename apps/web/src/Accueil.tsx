import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api } from "./client";
import { Partie } from "./Partie";
import { Plateau } from "./Plateau";
import { Bouton, Carte, Erreur } from "./ui";

interface Categorie { slug: string; nom: string; testament: "ancien" | "nouveau" }
interface Defi {
  id: string;
  statut: "en_attente" | "accepte" | "refuse" | "expire" | "termine";
  theme: string;
  niveau: number;
  envoye: boolean;
  adversaire: string;
  joue: boolean;
  mes_points: number | null;
  ses_points: number | null;
}
interface Rang { pseudo: string; points: number; rang: number; moi: boolean }
interface Membre { id: string; pseudo: string }

const NIVEAUX = ["Facile", "Moyen", "Difficile"];
const ONGLETS = { jouer: "Jouer", plateau: "Plateau", defis: "Défis", classement: "Classement", reglages: "Réglages" } as const;
type Onglet = keyof typeof ONGLETS;

const Liste = ({ etiquette, children, ...props }: { etiquette: string; children: ReactNode; name?: string; value?: string; onChange?: (e: { target: { value: string } }) => void }) => (
  <label className="block text-sm font-medium">
    {etiquette}
    <select {...props} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base">{children}</select>
  </label>
);

const Themes = ({ categories }: { categories: Categorie[] }) => (
  <>
    <option value="tout">Toute la Bible</option>
    {(["ancien", "nouveau"] as const).map((testament) => (
      <optgroup key={testament} label={testament === "ancien" ? "Ancien Testament" : "Nouveau Testament"}>
        <option value={testament}>{testament === "ancien" ? "Tout l'Ancien" : "Tout le Nouveau"} Testament</option>
        {categories.filter((c) => c.testament === testament).map((c) => <option key={c.slug} value={c.slug}>{c.nom}</option>)}
      </optgroup>
    ))}
  </>
);

const Niveaux = () => (
  <Liste etiquette="Niveau" name="niveau">
    {NIVEAUX.map((nom, i) => <option key={nom} value={i + 1}>{nom}</option>)}
  </Liste>
);

const lire = (e: FormEvent<HTMLFormElement>) => {
  e.preventDefault();
  const champs = new FormData(e.currentTarget);
  return { theme: String(champs.get("theme")), niveau: Number(champs.get("niveau")), adversaire: String(champs.get("adversaire")) };
};

// Exécute une action et affiche le refus du serveur s'il y en a un.
function useAction() {
  const [erreur, setErreur] = useState("");
  const [occupe, setOccupe] = useState(false);
  const agir = useCallback(async (action: () => Promise<unknown>) => {
    setErreur("");
    setOccupe(true);
    try {
      await action();
    } catch (e) {
      setErreur((e as Error).message);
    } finally {
      setOccupe(false);
    }
  }, []);
  return { erreur, occupe, agir };
}

function Solo({ categories, jouer }: { categories: Categorie[]; jouer: (id: string) => void }) {
  const { erreur, occupe, agir } = useAction();
  return (
    <Carte titre="Quiz solo">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          const { theme, niveau } = lire(e);
          void agir(async () => jouer((await api<{ id: string }>("/jeu/parties", { method: "POST", body: JSON.stringify({ theme, niveau }) })).id));
        }}
      >
        <Liste etiquette="Thème" name="theme"><Themes categories={categories} /></Liste>
        <Niveaux />
        <Erreur message={erreur} />
        <Bouton disabled={occupe}>Commencer (10 questions)</Bouton>
      </form>
    </Carte>
  );
}

function Defis({ categories, jouer }: { categories: Categorie[]; jouer: (id: string) => void }) {
  const [defis, setDefis] = useState<Defi[]>([]);
  const [membres, setMembres] = useState<Membre[]>([]);
  const [envoye, setEnvoye] = useState("");
  const { erreur, occupe, agir } = useAction();

  const charger = useCallback(async () => setDefis(await api<Defi[]>("/jeu/defis")), []);
  useEffect(() => void agir(async () => {
    setMembres(await api<Membre[]>("/jeu/membres"));
    await charger();
  }), [agir, charger]);

  const nomTheme = (theme: string) =>
    ({ tout: "Toute la Bible", ancien: "Ancien Testament", nouveau: "Nouveau Testament" })[theme] ?? categories.find((c) => c.slug === theme)?.nom ?? theme;
  const poster = <T,>(chemin: string) => api<T>(`/jeu/defis/${chemin}`, { method: "POST" });

  function etat(d: Defi) {
    if (d.statut === "termine") {
      const ecart = (d.mes_points ?? 0) - (d.ses_points ?? 0);
      return `${ecart > 0 ? "🏆 Gagné" : ecart < 0 ? "Perdu" : "Égalité"} : ${d.mes_points} contre ${d.ses_points}`;
    }
    if (d.statut === "refuse") return "Refusé";
    if (d.statut === "expire") return "Expiré";
    if (d.statut === "en_attente") return d.envoye ? "En attente de réponse" : "Te défie !";
    return d.joue ? `Tu as ${d.mes_points} points. En attente de son tour.` : "À toi de jouer";
  }

  return (
    <>
      <Carte titre="Mes défis">
        <Erreur message={erreur} />
        {defis.length === 0 && <p className="text-sm">Aucun défi pour le moment.</p>}
        <ul className="space-y-3">
          {defis.map((d) => (
            <li key={d.id} className="space-y-2 border-b border-slate-200 pb-3 text-sm last:border-0">
              <p className="font-bold">{d.adversaire}</p>
              <p className="text-slate-500">{nomTheme(d.theme)}, {NIVEAUX[d.niveau - 1]}</p>
              <p>{etat(d)}</p>
              {d.statut === "en_attente" && !d.envoye && (
                <div className="flex gap-2">
                  <Bouton disabled={occupe} onClick={() => void agir(async () => { await poster(`${d.id}/accepter`); await charger(); })}>Accepter</Bouton>
                  <Bouton disabled={occupe} onClick={() => void agir(async () => { await poster(`${d.id}/refuser`); await charger(); })}>Refuser</Bouton>
                </div>
              )}
              {d.statut === "accepte" && !d.joue && (
                <Bouton disabled={occupe} onClick={() => void agir(async () => jouer((await poster<{ id: string }>(`${d.id}/jouer`)).id))}>Jouer</Bouton>
              )}
            </li>
          ))}
        </ul>
      </Carte>
      <Carte titre="Lancer un défi">
        {membres.length === 0 ? (
          <p className="text-sm">Personne à défier pour le moment.</p>
        ) : (
          <form
            className="space-y-3"
            onSubmit={(e) => {
              const defi = lire(e);
              void agir(async () => {
                setEnvoye("");
                await api("/jeu/defis", { method: "POST", body: JSON.stringify(defi) });
                setEnvoye(membres.find((m) => m.id === defi.adversaire)?.pseudo ?? "");
                await charger();
              });
            }}
          >
            <Liste etiquette="Qui ?" name="adversaire">
              {membres.map((m) => <option key={m.id} value={m.id}>{m.pseudo}</option>)}
            </Liste>
            <Liste etiquette="Thème" name="theme"><Themes categories={categories} /></Liste>
            <Niveaux />
            <Erreur message={erreur} />
            <Bouton disabled={occupe}>Envoyer le défi</Bouton>
          </form>
        )}
        {envoye && (
          // Le message s'ouvre dans WhatsApp : l'appli n'y envoie aucun numéro ni aucune donnée d'elle-même.
          <a
            className="block text-center text-sm text-indigo-700 underline"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Je t'ai lancé un défi sur le Quiz biblique ! ${window.location.origin}`)}`}
          >
            Prévenir {envoye} sur WhatsApp
          </a>
        )}
      </Carte>
    </>
  );
}

function Classement({ categories }: { categories: Categorie[] }) {
  const [periode, setPeriode] = useState("mois");
  const [theme, setTheme] = useState("tout");
  const [rangs, setRangs] = useState<Rang[] | null>(null);
  const { erreur, agir } = useAction();
  useEffect(() => void agir(async () => setRangs(await api<Rang[]>(`/jeu/classement?periode=${periode}&theme=${theme}`))), [agir, periode, theme]);

  return (
    <Carte titre="Classement">
      <Liste etiquette="Période" value={periode} onChange={(e) => setPeriode(e.target.value)}>
        <option value="mois">Ce mois-ci</option>
        <option value="tout">Depuis le début</option>
      </Liste>
      <Liste etiquette="Catégorie" value={theme} onChange={(e) => setTheme(e.target.value)}><Themes categories={categories} /></Liste>
      <Erreur message={erreur} />
      {rangs?.length === 0 && <p className="text-sm">Pas encore de points ici.</p>}
      <ol className="space-y-1">
        {rangs?.map((l) => (
          <li key={`${l.rang}-${l.pseudo}`} className={`flex gap-3 rounded-lg px-2 py-1 ${l.moi ? "bg-indigo-100 font-bold" : ""}`}>
            <span className="w-8">{l.rang}.</span>
            <span className="flex-1">{l.pseudo}</span>
            <span>{l.points}</span>
          </li>
        ))}
      </ol>
    </Carte>
  );
}

function Reglages() {
  const [reglages, setReglages] = useState<{ recoit_defis: boolean; dans_classements: boolean } | null>(null);
  const { erreur, agir } = useAction();
  useEffect(() => void agir(async () => setReglages(await api("/jeu/preferences"))), [agir]);
  if (!reglages) return <Carte titre="Réglages"><Erreur message={erreur} /></Carte>;

  const case_ = (cle: keyof typeof reglages, texte: string) => (
    <label className="flex gap-2 text-sm">
      <input
        type="checkbox"
        className="mt-1"
        checked={reglages[cle]}
        onChange={(e) => {
          const neuf = { ...reglages, [cle]: e.target.checked };
          void agir(async () => {
            await api("/jeu/preferences", { method: "PUT", body: JSON.stringify(neuf) });
            setReglages(neuf);
          });
        }}
      />
      <span>{texte}</span>
    </label>
  );

  return (
    <Carte titre="Réglages">
      {case_("recoit_defis", "Les autres membres peuvent me défier")}
      {case_("dans_classements", "J'apparais dans les classements")}
      <Erreur message={erreur} />
    </Carte>
  );
}

export function Accueil() {
  const [onglet, setOnglet] = useState<Onglet>(() => (sessionStorage.getItem("plateau") ? "plateau" : "jouer"));
  const [partie, setPartie] = useState<string | null>(null);
  const [categories, setCategories] = useState<Categorie[]>([]);
  useEffect(() => void api<Categorie[]>("/jeu/themes").then(setCategories, () => {}), []);

  if (partie) return <Partie id={partie} quitter={() => setPartie(null)} />;
  return (
    <>
      <nav className="flex gap-1">
        {(Object.keys(ONGLETS) as Onglet[]).map((cle) => (
          <button
            key={cle}
            onClick={() => setOnglet(cle)}
            aria-current={cle === onglet ? "page" : undefined}
            className={`flex-1 rounded-lg px-1 py-2 text-sm font-semibold ${cle === onglet ? "bg-white text-indigo-900" : "bg-indigo-900"}`}
          >
            {ONGLETS[cle]}
          </button>
        ))}
      </nav>
      {onglet === "jouer" && <Solo categories={categories} jouer={setPartie} />}
      {onglet === "plateau" && <Plateau />}
      {onglet === "defis" && <Defis categories={categories} jouer={setPartie} />}
      {onglet === "classement" && <Classement categories={categories} />}
      {onglet === "reglages" && <Reglages />}
    </>
  );
}
