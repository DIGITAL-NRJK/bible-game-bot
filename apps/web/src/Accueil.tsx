import type { Fete } from "@quiz/game";
import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { api, auth } from "./client";
import { BanniereFete } from "./Fete";
import { Illustration } from "./Illustration";
import { Partie } from "./Partie";
import { Plateau } from "./Plateau";
import { MonCode } from "./Recuperation";
import { Bouton, Carte, Erreur, Titre } from "./ui";

interface Categorie { slug: string; nom: string; testament: "ancien" | "nouveau"; jouable: boolean }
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
    <select {...props} className="mt-1 w-full rounded-xl border border-bord bg-case px-3 py-2.5 text-base text-creme">{children}</select>
  </label>
);

const nomTheme = (categories: Categorie[], theme: string) =>
  ({ tout: "Toute la Bible", ancien: "Ancien Testament", nouveau: "Nouveau Testament" })[theme] ?? categories.find((c) => c.slug === theme)?.nom ?? theme;
interface Tirage { theme: string; niveau: number }
const annonce = (categories: Categorie[], t: Tirage) => `${nomTheme(categories, t.theme)}, ${NIVEAUX[t.niveau - 1]}`;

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

const CARTE_THEME =
  "group overflow-hidden rounded-2xl border border-[#a28a58] bg-panneau text-left shadow-[0_6px_15px_#0005] transition hover:-translate-y-0.5 hover:border-or focus-visible:outline-2 focus-visible:outline-offset-3 focus-visible:outline-or active:scale-[.985]";

function CarteTheme({ theme, nom, choisir, vide }: { theme: string; nom: string; choisir: () => void; vide?: boolean }) {
  return (
    <button onClick={choisir} disabled={vide} className={`${CARTE_THEME} flex flex-col disabled:pointer-events-none disabled:opacity-60`}>
      <Illustration theme={theme} className="aspect-video w-full" />
      <span className="flex flex-1 flex-col justify-between gap-2 p-2.5">
        <span className="font-bold leading-tight">{nom}</span>
        <span aria-hidden className="rounded-lg bg-or py-1.5 text-center text-sm font-bold text-encre">{vide ? "Bientôt" : "Jouer →"}</span>
      </span>
    </button>
  );
}

function Solo({ categories, jouer }: { categories: Categorie[]; jouer: (id: string, tirage?: string) => void }) {
  const [choisi, setChoisi] = useState<{ theme: string; nom: string } | null>(null);
  const { erreur, occupe, agir } = useAction();
  const choisir = (theme: string, nom: string) => () => {
    setChoisi({ theme, nom });
    window.scrollTo({ top: 0 });
  };

  if (choisi) {
    return (
      <div className="mx-auto max-w-lg space-y-3">
        <button onClick={() => setChoisi(null)} className="text-sm text-doux">← Retour</button>
        <section className="overflow-hidden rounded-2xl border border-[#a28a58] bg-panneau">
          <Illustration theme={choisi.theme} className="aspect-video w-full" />
          <div className="space-y-3 p-4">
            <h2 className="text-2xl font-extrabold">{choisi.nom}</h2>
            <p className="text-sm text-doux">Jusqu'à 10 questions. Choisis ton niveau.</p>
            <Erreur message={erreur} />
            {NIVEAUX.map((niveau, i) => (
              <Bouton
                key={niveau}
                disabled={occupe}
                onClick={() =>
                  void agir(async () =>
                    jouer((await api<{ id: string }>("/jeu/parties", { method: "POST", body: JSON.stringify({ theme: choisi.theme, niveau: i + 1 }) })).id),
                  )
                }
              >
                {niveau} {"★".repeat(i + 1)}
              </Bouton>
            ))}
          </div>
        </section>
      </div>
    );
  }

  const auHasard = () =>
    void agir(async () => {
      const partie = await api<Tirage & { id: string }>("/jeu/parties", { method: "POST", body: JSON.stringify({ theme: "hasard" }) });
      jouer(partie.id, annonce(categories, partie));
    });

  return (
    <div className="space-y-5">
      <div className="mx-auto max-w-lg space-y-2">
        <Bouton disabled={occupe} onClick={auHasard}>🎲 Aléatoire</Bouton>
        <p className="text-center text-sm text-doux">Thème et niveau tirés au sort.</p>
        <Erreur message={erreur} />
      </div>
      <button onClick={choisir("tout", "Toute la Bible")} className={`${CARTE_THEME} relative block w-full lg:flex lg:items-center`}>
        <Illustration theme="tout" className="h-48 w-full lg:aspect-video lg:h-auto lg:w-1/2" />
        <span className="absolute inset-x-0 bottom-0 flex items-end justify-between gap-3 bg-linear-to-t from-[#101b2d] to-transparent p-3 pt-10 lg:static lg:flex-1 lg:flex-col lg:items-start lg:justify-center lg:gap-6 lg:bg-none lg:p-8">
          <span>
            <span className="block text-2xl font-black uppercase tracking-tight text-or-clair lg:text-4xl">Toute la Bible</span>
            <span className="block text-sm">Quiz solo, 10 questions</span>
          </span>
          <span aria-hidden className="rounded-lg bg-or px-3 py-2 text-sm font-bold text-encre">Jouer →</span>
        </span>
      </button>
      {(["ancien", "nouveau"] as const).map((testament) => {
        const nom = testament === "ancien" ? "Ancien Testament" : "Nouveau Testament";
        return (
          <section key={testament}>
            <Titre>{nom}</Titre>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <CarteTheme theme={testament} nom={testament === "ancien" ? "Tout l'Ancien" : "Tout le Nouveau"} choisir={choisir(testament, nom)} />
              {categories
                .filter((c) => c.testament === testament)
                // Sous le titre du testament, « Divers » suffit sur la carte.
                .map((c) => <CarteTheme key={c.slug} theme={c.slug} nom={c.slug.endsWith("-divers") ? "Divers" : c.nom} choisir={choisir(c.slug, c.nom)} vide={!c.jouable} />)}
            </div>
          </section>
        );
      })}
    </div>
  );
}

function Defis({ categories, jouer }: { categories: Categorie[]; jouer: (id: string) => void }) {
  const [defis, setDefis] = useState<Defi[]>([]);
  const [membres, setMembres] = useState<Membre[]>([]);
  const [envoye, setEnvoye] = useState("");
  const [tire, setTire] = useState("");
  const [theme, setTheme] = useState("tout");
  const { erreur, occupe, agir } = useAction();

  const charger = useCallback(async () => setDefis(await api<Defi[]>("/jeu/defis")), []);
  useEffect(() => void agir(async () => {
    setMembres(await api<Membre[]>("/jeu/membres"));
    await charger();
  }), [agir, charger]);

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
    <div className="grid gap-4 lg:grid-cols-2 lg:items-start">
      <Carte titre="Mes défis" ton="violet">
        <Erreur message={erreur} />
        {defis.length === 0 && <p className="text-sm">Aucun défi pour le moment.</p>}
        <ul className="space-y-3">
          {defis.map((d) => (
            <li key={d.id} className="space-y-2 rounded-xl border border-white/10 bg-black/20 p-3 text-sm">
              <p className="text-base font-bold">⚔️ {d.adversaire}</p>
              <p className="text-doux">{annonce(categories, d)}</p>
              <p className="font-semibold text-or-clair">{etat(d)}</p>
              {d.statut === "en_attente" && !d.envoye && (
                <div className="flex gap-2">
                  <Bouton disabled={occupe} onClick={() => void agir(async () => { await poster(`${d.id}/accepter`); await charger(); })}>Accepter</Bouton>
                  <Bouton secondaire disabled={occupe} onClick={() => void agir(async () => { await poster(`${d.id}/refuser`); await charger(); })}>Refuser</Bouton>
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
                const cree = await api<Tirage>("/jeu/defis", { method: "POST", body: JSON.stringify(defi) });
                setTire(defi.theme === "hasard" ? annonce(categories, cree) : "");
                setEnvoye(membres.find((m) => m.id === defi.adversaire)?.pseudo ?? "");
                await charger();
              });
            }}
          >
            <Liste etiquette="Qui ?" name="adversaire">
              {membres.map((m) => <option key={m.id} value={m.id}>{m.pseudo}</option>)}
            </Liste>
            <Liste etiquette="Thème" name="theme" value={theme} onChange={(e) => setTheme(e.target.value)}>
              <option value="hasard">🎲 Aléatoire (thème et niveau)</option>
              <Themes categories={categories} />
            </Liste>
            {theme !== "hasard" && <Niveaux />}
            <Erreur message={erreur} />
            <Bouton disabled={occupe}>Envoyer le défi</Bouton>
          </form>
        )}
        {tire && <p role="status" className="text-center text-sm font-bold text-or-clair">🎲 Tiré au sort : {tire}</p>}
        {envoye && (
          // Le message s'ouvre dans WhatsApp : l'appli n'y envoie aucun numéro ni aucune donnée d'elle-même.
          <a
            className="block text-center text-sm text-or underline"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Je t'ai lancé un défi sur le Quiz biblique ! ${window.location.origin}`)}`}
          >
            Prévenir {envoye} sur WhatsApp
          </a>
        )}
      </Carte>
    </div>
  );
}

function Classement({ categories }: { categories: Categorie[] }) {
  const [periode, setPeriode] = useState("mois");
  const [theme, setTheme] = useState("tout");
  const [rangs, setRangs] = useState<Rang[] | null>(null);
  const { erreur, agir } = useAction();
  // Ce qui peut expliquer qu'on ne se voie pas dans le tableau.
  const admin = (auth.useSession().data?.user as { role?: string } | undefined)?.role === "admin";
  const [masque, setMasque] = useState(false);
  useEffect(() => void api<{ dans_classements: boolean }>("/jeu/preferences").then((p) => setMasque(!p.dans_classements), () => {}), []);
  const absence = admin
    ? "Le compte administrateur n'apparaît jamais dans les classements. Pour y figurer, quitte ce compte et entre comme joueur avec un lien de groupe."
    : masque
      ? "Tu n'apparais pas : « J'apparais dans les classements » est décoché dans les Réglages."
      : "";
  useEffect(() => void agir(async () => setRangs(await api<Rang[]>(`/jeu/classement?periode=${periode}&theme=${theme}`))), [agir, periode, theme]);

  return (
    <Carte titre="🏆 Classement" ton="violet">
      <Liste etiquette="Période" value={periode} onChange={(e) => setPeriode(e.target.value)}>
        <option value="mois">Ce mois-ci</option>
        <option value="tout">Depuis le début</option>
      </Liste>
      <Liste etiquette="Catégorie" value={theme} onChange={(e) => setTheme(e.target.value)}><Themes categories={categories} /></Liste>
      <Erreur message={erreur} />
      {absence && <p className="rounded-xl border border-or/50 bg-case p-3 text-sm text-or-clair">{absence}</p>}
      {rangs?.length === 0 && (
        <p className="text-sm">
          Pas encore de points ici. Ils viennent du quiz solo et des défis (pas du plateau), à chaque bonne réponse{periode === "mois" ? " de ce mois-ci" : ""}.
        </p>
      )}
      <ol className="space-y-1">
        {rangs?.map((l) => (
          <li key={`${l.rang}-${l.pseudo}`} className={`flex items-center gap-3 rounded-xl border-b border-white/10 px-2 py-2 ${l.moi ? "bg-or font-bold text-encre" : ""}`}>
            <span className={`w-8 font-bold ${l.moi ? "" : "text-or"}`}>#{l.rang}</span>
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
        className="mt-1 accent-or"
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
      <MonCode />
    </Carte>
  );
}

export function Accueil({ fete, message }: { fete: Fete; message: string }) {
  const [onglet, setOnglet] = useState<Onglet>(() => (sessionStorage.getItem("plateau") ? "plateau" : "jouer"));
  const [partie, setPartie] = useState<{ id: string; tirage?: string } | null>(null);
  const jouer = (id: string, tirage?: string) => setPartie({ id, tirage });
  const [categories, setCategories] = useState<Categorie[]>([]);
  useEffect(() => void api<Categorie[]>("/jeu/themes").then(setCategories, () => {}), []);

  if (partie) {
    return (
      <div className="mx-auto max-w-xl">
        <Partie id={partie.id} tirage={partie.tirage} quitter={() => setPartie(null)} />
      </div>
    );
  }
  return (
    <>
      <BanniereFete
        fete={fete}
        message={message}
        jouer={async () => jouer((await api<{ id: string }>("/jeu/parties", { method: "POST", body: JSON.stringify({ fete }) })).id)}
      />
      <nav className="mx-auto flex max-w-xl gap-1">
        {(Object.keys(ONGLETS) as Onglet[]).map((cle) => (
          <button
            key={cle}
            onClick={() => setOnglet(cle)}
            aria-current={cle === onglet ? "page" : undefined}
            className={`flex-1 rounded-full border px-1 py-2 text-sm font-bold ${cle === onglet ? "border-or bg-or text-encre" : "border-bord bg-case text-creme"}`}
          >
            {ONGLETS[cle]}
          </button>
        ))}
      </nav>
      {onglet === "jouer" && <Solo categories={categories} jouer={jouer} />}
      {onglet === "plateau" && <Plateau />}
      {onglet === "defis" && <Defis categories={categories} jouer={jouer} />}
      <div className="mx-auto max-w-xl empty:hidden">
        {onglet === "classement" && <Classement categories={categories} />}
        {onglet === "reglages" && <Reglages />}
      </div>
    </>
  );
}
