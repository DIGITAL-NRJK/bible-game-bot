import { useEffect, useState, type FormEvent } from "react";
import { api } from "./client";
import { Bouton, Carte, Champ, Erreur } from "./ui";

const NOUVEAU = "nouveau-code";

const Code = ({ code }: { code: string }) => (
  <p className="rounded-xl border border-or bg-case p-3 text-center font-mono text-xl font-bold tracking-widest text-or-clair select-all">{code}</p>
);
const CONSIGNE = "Note-le ou fais une capture d'écran : il ne sera plus affiché. Ne le donne à personne.";

/** Sur l'écran d'entrée : retrouver son compte avec son code. */
export function Retrouver() {
  const [erreur, setErreur] = useState("");

  async function envoyer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const saisie = String(new FormData(e.currentTarget).get("code"));
    try {
      const { code } = await api<{ code: string }>("/auth/sign-in/recuperation", { method: "POST", body: JSON.stringify({ code: saisie }) });
      // L'ancien code vient de servir : le suivant est affiché après le rechargement.
      sessionStorage.setItem(NOUVEAU, code);
      window.location.reload();
    } catch (refus) {
      setErreur((refus as Error).message);
    }
  }

  return (
    <details className="rounded-2xl bg-white/10 p-4 text-sm">
      <summary className="cursor-pointer">J'ai déjà un compte (code de récupération)</summary>
      <form onSubmit={envoyer} className="mt-3 space-y-3 rounded-xl bg-panneau p-4">
        <Champ etiquette="Mon code de récupération" name="code" required autoComplete="off" autoCapitalize="characters" maxLength={20} />
        <Erreur message={erreur} />
        <Bouton>Retrouver mon compte</Bouton>
      </form>
    </details>
  );
}

/** En haut de l'accueil : le nouveau code après une récupération, ou le rappel d'en créer un. */
export function RappelCode() {
  const [code, setCode] = useState(() => sessionStorage.getItem(NOUVEAU) ?? "");
  const [manque, setManque] = useState(false);
  const [erreur, setErreur] = useState("");
  useEffect(() => void api<{ existe: boolean }>("/jeu/recuperation").then((r) => setManque(!r.existe), () => {}), []);

  async function creer() {
    try {
      setCode((await api<{ code: string }>("/jeu/recuperation", { method: "POST" })).code);
    } catch (e) {
      setErreur((e as Error).message);
    }
  }
  function note() {
    sessionStorage.removeItem(NOUVEAU);
    setCode("");
    setManque(false);
  }

  if (!code && !manque) return null;
  return (
    <div className="mx-auto max-w-xl">
      <Carte titre="Ton code de récupération">
        {code ? (
          <>
            <Code code={code} />
            <p className="text-sm">{CONSIGNE}</p>
            <Bouton onClick={note}>C'est noté</Bouton>
          </>
        ) : (
          <>
            <p className="text-sm">Sans lui, tu perds ton compte et tes points si tu changes de téléphone ou si tu quittes.</p>
            <Erreur message={erreur} />
            <Bouton onClick={creer}>Créer mon code</Bouton>
          </>
        )}
      </Carte>
    </div>
  );
}

/** Dans les réglages : remplacer un code perdu. */
export function MonCode() {
  const [code, setCode] = useState("");
  const [erreur, setErreur] = useState("");

  async function creer() {
    if (!window.confirm("Un nouveau code annule l'ancien. Continuer ?")) return;
    try {
      setCode((await api<{ code: string }>("/jeu/recuperation", { method: "POST" })).code);
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  return (
    <div className="space-y-2 border-t border-white/10 pt-3">
      {code && (
        <>
          <Code code={code} />
          <p className="text-sm">{CONSIGNE}</p>
        </>
      )}
      <Erreur message={erreur} />
      <Bouton secondaire onClick={creer}>Nouveau code de récupération</Bouton>
    </div>
  );
}
