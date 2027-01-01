import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, auth } from "./client";
import { Bouton, Carte, Champ, Erreur } from "./ui";

interface Invitation { id: string; libelle: string; utilisations: number; max_utilisations: number; revoquee: boolean; validation: boolean; lien: string | null }

export function ConnexionAdmin() {
  const [erreur, setErreur] = useState("");

  async function connexion() {
    const resultat = await auth.signIn.passkey();
    setErreur(resultat?.error ? "Connexion refusée." : "");
  }
  async function creerPremierAdmin(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const jeton = String(new FormData(e.currentTarget).get("jeton")).trim();
    const resultat = await auth.passkey.addPasskey({ context: jeton, createSession: true, name: "Premier appareil" });
    if (resultat?.error) setErreur("Création refusée : jeton faux, ou un administrateur existe déjà.");
    else window.location.reload();
  }

  return (
    <>
      <Carte titre="Espace responsable">
        <Bouton onClick={connexion}>Se connecter avec ma passkey</Bouton>
        <Erreur message={erreur} />
      </Carte>
      <details className="rounded-2xl bg-white/10 p-4 text-sm">
        <summary className="cursor-pointer">Première installation</summary>
        <form onSubmit={creerPremierAdmin} className="mt-3 space-y-3 rounded-xl bg-panneau p-4">
          <Champ etiquette="Jeton d'installation" name="jeton" type="password" required autoComplete="off" />
          <Bouton>Créer le premier administrateur</Bouton>
        </form>
      </details>
    </>
  );
}

interface Cle { id: string; name?: string | null; createdAt: string | Date }

export function ClesAcces() {
  const [cles, setCles] = useState<Cle[]>([]);
  const [erreur, setErreur] = useState("");
  const [aConfirmer, setAConfirmer] = useState(false);

  const charger = useCallback(async () => {
    const { data } = await auth.passkey.listUserPasskeys();
    setCles(data ?? []);
  }, []);
  useEffect(() => void charger(), [charger]);

  function signaler(e: { code?: string; message?: string }, defaut: string) {
    setAConfirmer(e.code === "IDENTIFICATION_ANCIENNE");
    setErreur(e.code === "IDENTIFICATION_ANCIENNE" ? "Confirme d'abord ton identité, puis recommence." : defaut);
  }
  async function confirmer() {
    const resultat = await auth.signIn.passkey();
    if (resultat?.error) return setErreur("Identité non confirmée.");
    setAConfirmer(false);
    setErreur("");
  }
  async function ajouter() {
    setErreur("");
    const resultat = await auth.passkey.addPasskey({ name: "Clé de secours" });
    if (resultat?.error) signaler(resultat.error, "Clé non ajoutée. Un appareil qui en a déjà une ne peut pas en créer une autre.");
    await charger();
  }
  async function retirer(cle: Cle) {
    if (!window.confirm("Retirer cette clé d'accès ? Elle ne permettra plus de se connecter.")) return;
    setErreur("");
    const resultat = await auth.passkey.deletePasskey({ id: cle.id });
    if (resultat?.error) signaler(resultat.error, "Clé non retirée.");
    await charger();
  }

  return (
    <Carte titre="Mes clés d'accès" className="lg:col-start-1 lg:row-start-2">
      {cles.length === 1 && (
        <p className="rounded-lg border border-amber-400/50 bg-amber-950/60 p-3 text-sm text-amber-100">
          Ajoute une clé de secours sur un autre appareil ou un autre gestionnaire de mots de passe : sans elle, perdre la
          tienne bloque l'accès.
        </p>
      )}
      <ul className="divide-y divide-white/10 text-sm">
        {cles.map((c) => (
          <li key={c.id} className="flex justify-between gap-3 py-2">
            <span>{c.name || "Clé d'accès"} · ajoutée le {new Date(c.createdAt).toLocaleDateString("fr-FR")}</span>
            {cles.length > 1 && <button onClick={() => retirer(c)} className="text-red-300 underline">Retirer</button>}
          </li>
        ))}
      </ul>
      <Erreur message={erreur} />
      {aConfirmer ? <Bouton onClick={confirmer}>Confirmer mon identité</Bouton> : <Bouton onClick={ajouter}>Ajouter une clé de secours</Bouton>}
    </Carte>
  );
}

export function Invitations() {
  const [liste, setListe] = useState<Invitation[]>([]);
  const [copie, setCopie] = useState("");
  const [erreur, setErreur] = useState("");

  const charger = useCallback(() => api<Invitation[]>("/admin/invitations").then(setListe, (e: Error) => setErreur(e.message)), []);
  useEffect(() => void charger(), [charger]);

  async function agir(action: () => Promise<unknown>) {
    setErreur("");
    await action().catch((e: Error) => setErreur(e.message));
    await charger();
  }
  function creer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formulaire = e.currentTarget;
    const champs = new FormData(formulaire);
    void agir(async () => {
      await api("/admin/invitations", {
        method: "POST",
        body: JSON.stringify({ libelle: champs.get("libelle"), places: Number(champs.get("places")) }),
      });
      formulaire.reset();
    });
  }
  async function copier(i: Invitation) {
    await navigator.clipboard.writeText(i.lien!);
    setCopie(i.id);
  }
  const whatsapp = (i: Invitation) =>
    `https://wa.me/?text=${encodeURIComponent(`Rejoins le quiz biblique (${i.libelle}) : ${i.lien}`)}`;

  function changerPlaces(i: Invitation) {
    const saisie = window.prompt(`Nombre maximum de joueurs pour « ${i.libelle} »`, String(i.max_utilisations));
    if (saisie) void agir(() => api(`/admin/invitations/${i.id}`, { method: "PATCH", body: JSON.stringify({ places: Number(saisie) }) }));
  }
  function remplacer(i: Invitation) {
    if (window.confirm("L'ancien lien ne marchera plus. Les joueurs déjà inscrits restent. Continuer ?")) {
      setCopie("");
      void agir(() => api(`/admin/invitations/${i.id}/remplacer`, { method: "POST" }));
    }
  }
  function valider(i: Invitation) {
    void agir(() => api(`/admin/invitations/${i.id}/validation`, { method: "PATCH", body: JSON.stringify({ active: !i.validation }) }));
  }
  function desactiver(i: Invitation) {
    if (window.confirm(`Désactiver définitivement le lien « ${i.libelle} » ?`)) {
      void agir(() => api(`/admin/invitations/${i.id}`, { method: "DELETE" }));
    }
  }

  return (
    <>
      <Carte titre="Nouveau groupe" className="lg:col-start-1 lg:row-start-1">
        <form onSubmit={creer} className="space-y-3">
          <Champ etiquette="Nom du groupe" name="libelle" required maxLength={60} placeholder="Jeunes 15-17 ans" />
          <Champ etiquette="Places maximum" name="places" type="number" min={1} max={300} defaultValue={30} required />
          <Bouton>Créer le lien</Bouton>
        </form>
        <Erreur message={erreur} />
      </Carte>
      <Carte titre="Liens d'invitation" className="lg:col-span-2 lg:col-start-2 lg:row-span-2 lg:row-start-1">
        {liste.length === 0 && <p className="text-sm text-doux">Aucun lien.</p>}
        <ul className="divide-y divide-white/10">
          {liste.map((i) => (
            <li key={i.id} className="space-y-1 py-3 text-sm">
              <strong>{i.libelle}</strong>
              <span className="block text-doux">
                {i.utilisations}/{i.max_utilisations} places{i.revoquee && " · désactivé"}
                {i.validation && !i.revoquee && " · nouveaux à valider"}
              </span>
              {i.lien && <span className="block break-all font-mono text-xs">{i.lien}</span>}
              {!i.revoquee && (
                <span className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-or underline">
                  {i.lien && <button onClick={() => copier(i)}>{copie === i.id ? "Copié ✓" : "Copier"}</button>}
                  {i.lien && <a href={whatsapp(i)} target="_blank" rel="noreferrer">WhatsApp</a>}
                  <button onClick={() => changerPlaces(i)}>Places</button>
                  <button onClick={() => remplacer(i)}>Remplacer</button>
                  <button onClick={() => valider(i)}>{i.validation ? "Ne plus valider les nouveaux" : "Valider les nouveaux"}</button>
                  <button onClick={() => desactiver(i)} className="text-red-300">Désactiver</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Carte>
    </>
  );
}

interface Joueur { id: string; pseudo: string; repere: string; arrive_le: string; vu_le: string; en_attente: boolean; groupe_id: string | null; groupe: string | null }

const jour = (date: string) => new Date(date).toLocaleDateString("fr-FR");

// Sur ordinateur, la liste des participants se lit en colonnes.
const COLONNES = "lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_5.5rem_5.5rem_21rem] lg:items-center lg:gap-x-3";

export function Participants() {
  const [liste, setListe] = useState<Joueur[] | null>(null);
  const [recherche, setRecherche] = useState("");
  const [choix, setChoix] = useState("tous");
  const [erreur, setErreur] = useState("");
  const [aConfirmer, setAConfirmer] = useState(false);
  const [codeDonne, setCodeDonne] = useState<{ pour: string; code: string } | null>(null);

  const [liens, setLiens] = useState<Invitation[]>([]);

  const charger = useCallback(
    () =>
      Promise.all([api<Joueur[]>("/admin/joueurs"), api<Invitation[]>("/admin/invitations")]).then(
        ([joueurs, invitations]) => (setListe(joueurs), setLiens(invitations)),
        (e: Error) => setErreur(e.message),
      ),
    [],
  );
  useEffect(() => void charger(), [charger]);

  async function agir(action: () => Promise<unknown>) {
    setErreur("");
    setAConfirmer(false);
    await action().catch((e: Error & { code?: string }) => {
      setAConfirmer(e.code === "IDENTIFICATION_ANCIENNE");
      setErreur(e.code === "IDENTIFICATION_ANCIENNE" ? "Confirme d'abord ton identité, puis recommence." : e.message);
    });
    await charger();
  }
  async function confirmer() {
    const resultat = await auth.signIn.passkey();
    if (resultat?.error) return setErreur("Identité non confirmée.");
    setAConfirmer(false);
    setErreur("");
  }
  function renommer(j: Joueur) {
    const pseudo = window.prompt(`Nouveau pseudo pour « ${j.repere} »`, j.pseudo);
    if (pseudo && pseudo !== j.pseudo) void agir(() => api(`/admin/joueurs/${j.id}`, { method: "PATCH", body: JSON.stringify({ pseudo }) }));
  }
  function supprimer(j: Joueur) {
    if (window.confirm(`Supprimer définitivement « ${j.repere} » ? Ses parties, ses points et ses défis seront effacés.`)) {
      void agir(() => api(`/admin/joueurs/${j.id}`, { method: "DELETE" }));
    }
  }

  // Les liens désactivés ne sont proposés qu'à ceux qui y sont déjà.
  const choixGroupe = (j: Joueur) => (
    <select
      aria-label={`Groupe de ${j.repere}`}
      value={j.groupe_id ?? ""}
      onChange={(e) => {
        const invitation = e.target.value;
        void agir(() => api(`/admin/joueurs/${j.id}/groupe`, { method: "PATCH", body: JSON.stringify({ invitation }) }));
      }}
      className="w-full min-w-0 rounded-lg border border-bord bg-case px-2 py-1.5 text-sm text-creme"
    >
      {!j.groupe_id && <option value="" disabled>Groupe non noté</option>}
      {liens.filter((l) => !l.revoquee || l.id === j.groupe_id).map((l) => <option key={l.id} value={l.id}>{l.libelle}</option>)}
    </select>
  );

  function refuser(j: Joueur) {
    if (window.confirm(`Refuser l'arrivée de « ${j.repere} » ?`)) void agir(() => api(`/admin/joueurs/${j.id}`, { method: "DELETE" }));
  }
  function donnerCode(j: Joueur) {
    if (!window.confirm(`Créer un code de récupération pour « ${j.repere} » ? Vérifie d'abord que c'est bien la personne : ce code ouvre son compte.`)) return;
    setCodeDonne(null);
    void agir(async () => setCodeDonne({ pour: j.repere, code: (await api<{ code: string }>(`/admin/joueurs/${j.id}/code`, { method: "POST" })).code }));
  }

  const cleGroupe = (j: Joueur) => j.groupe_id ?? "sans";
  const groupes = new Map(liste?.flatMap((j) => (j.groupe_id ? [[j.groupe_id, j.groupe ?? ""] as const] : [])));
  // Si le dernier joueur du groupe choisi disparaît, on revient à tous.
  const filtre = liste?.some((j) => cleGroupe(j) === choix) ? choix : "tous";
  const visibles = liste?.filter(
    (j) => (filtre === "tous" || cleGroupe(j) === filtre) && j.repere.toLowerCase().includes(recherche.trim().toLowerCase()),
  );
  const compte = liste && (visibles!.length === liste.length ? liste.length : `${visibles!.length} sur ${liste.length}`);

  return (
    <Carte titre={`Participants${liste ? ` (${compte})` : ""}`} className="lg:col-span-3 lg:row-start-3">
      <div className="space-y-3 lg:grid lg:grid-cols-2 lg:gap-3 lg:space-y-0">
        <Champ etiquette="Chercher un pseudo" type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} />
        <label className="block text-sm font-medium">
          Groupe
          <select value={filtre} onChange={(e) => setChoix(e.target.value)} className="mt-1 w-full rounded-xl border border-bord bg-case px-3 py-2.5 text-base text-creme">
            <option value="tous">Tous les groupes</option>
            {[...groupes].map(([id, nom]) => <option key={id} value={id}>{nom}</option>)}
            {liste?.some((j) => !j.groupe_id) && <option value="sans">Groupe non noté</option>}
          </select>
        </label>
      </div>
      <Erreur message={erreur} />
      {aConfirmer && <Bouton onClick={confirmer}>Confirmer mon identité</Bouton>}
      {codeDonne && (
        <p role="status" className="rounded-xl border border-or bg-case p-3 text-sm">
          Code pour {codeDonne.pour}, à lui remettre en main propre :{" "}
          <strong className="font-mono text-base text-or-clair select-all">{codeDonne.code}</strong>
        </p>
      )}
      {visibles?.length === 0 && <p className="text-sm text-doux">Aucun participant.</p>}
      {Boolean(visibles?.length) && (
        <div aria-hidden className={`hidden border-b border-white/10 pb-2 text-xs font-bold uppercase text-doux ${COLONNES}`}>
          <span>Pseudo</span><span>Groupe</span><span>Arrivé</span><span>Vu</span><span>Actions</span>
        </div>
      )}
      <ul className="max-h-96 divide-y divide-white/10 overflow-y-auto lg:max-h-[70vh]">
        {visibles?.map((j) => (
          <li key={j.id} className={`space-y-1 py-3 text-sm lg:space-y-0 lg:py-2 ${COLONNES}`}>
            <span className="block">
              <strong>{j.repere}</strong>
              {j.en_attente && <span className="hidden font-bold text-or-clair lg:block">En attente de ton accord</span>}
            </span>
            <span className="block text-doux lg:hidden">Arrivé le {jour(j.arrive_le)} · vu le {jour(j.vu_le)}</span>
            <span className="block">{choixGroupe(j)}</span>
            <span className="hidden text-doux lg:block">{jour(j.arrive_le)}</span>
            <span className="hidden text-doux lg:block">{jour(j.vu_le)}</span>
            {j.en_attente && <span className="block font-bold text-or-clair lg:hidden">En attente de ton accord</span>}
            <span className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-or underline lg:pt-0">
              {j.en_attente ? (
                <>
                  <button onClick={() => void agir(() => api(`/admin/joueurs/${j.id}/accepter`, { method: "POST" }))}>Accepter</button>
                  <button onClick={() => refuser(j)} className="text-red-300">Refuser</button>
                </>
              ) : (
                <>
                  <button onClick={() => renommer(j)}>Renommer</button>
                  <button onClick={() => donnerCode(j)}>Code de récupération</button>
                  <button onClick={() => supprimer(j)} className="text-red-300">Supprimer</button>
                </>
              )}
            </span>
          </li>
        ))}
      </ul>
    </Carte>
  );
}
