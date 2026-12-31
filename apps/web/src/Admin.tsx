import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, auth } from "./client";
import { Bouton, Carte, Champ, Erreur } from "./ui";

interface Invitation { id: string; libelle: string; utilisations: number; max_utilisations: number; revoquee: boolean; lien: string | null }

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
        <form onSubmit={creerPremierAdmin} className="mt-3 space-y-3 rounded-xl bg-white p-4 text-slate-900">
          <Champ etiquette="Jeton d'installation" name="jeton" type="password" required autoComplete="off" />
          <Bouton>Créer le premier administrateur</Bouton>
        </form>
      </details>
    </>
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
  function desactiver(i: Invitation) {
    if (window.confirm(`Désactiver définitivement le lien « ${i.libelle} » ?`)) {
      void agir(() => api(`/admin/invitations/${i.id}`, { method: "DELETE" }));
    }
  }

  return (
    <>
      <Carte titre="Nouveau groupe">
        <form onSubmit={creer} className="space-y-3">
          <Champ etiquette="Nom du groupe" name="libelle" required maxLength={60} placeholder="Jeunes 15-17 ans" />
          <Champ etiquette="Places maximum" name="places" type="number" min={1} max={300} defaultValue={30} required />
          <Bouton>Créer le lien</Bouton>
        </form>
        <Erreur message={erreur} />
      </Carte>
      <Carte titre="Liens d'invitation">
        {liste.length === 0 && <p className="text-sm text-slate-500">Aucun lien.</p>}
        <ul className="divide-y divide-slate-200">
          {liste.map((i) => (
            <li key={i.id} className="space-y-1 py-3 text-sm">
              <strong>{i.libelle}</strong>
              <span className="block text-slate-500">
                {i.utilisations}/{i.max_utilisations} places{i.revoquee && " · désactivé"}
              </span>
              {i.lien && <span className="block break-all font-mono text-xs">{i.lien}</span>}
              {!i.revoquee && (
                <span className="flex flex-wrap gap-x-4 gap-y-1 pt-1 text-indigo-700 underline">
                  {i.lien && <button onClick={() => copier(i)}>{copie === i.id ? "Copié ✓" : "Copier"}</button>}
                  {i.lien && <a href={whatsapp(i)} target="_blank" rel="noreferrer">WhatsApp</a>}
                  <button onClick={() => changerPlaces(i)}>Places</button>
                  <button onClick={() => remplacer(i)}>Remplacer</button>
                  <button onClick={() => desactiver(i)} className="text-red-700">Désactiver</button>
                </span>
              )}
            </li>
          ))}
        </ul>
      </Carte>
    </>
  );
}
