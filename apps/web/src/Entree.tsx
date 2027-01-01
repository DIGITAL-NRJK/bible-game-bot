import { useState, type FormEvent } from "react";
import { auth } from "./client";
import { Retrouver } from "./Recuperation";
import { Bouton, Carte, Champ, Erreur } from "./ui";

// Un lien partagé porte le code : le joueur n'a plus qu'à choisir son pseudo.
const codeDuLien = () => new URLSearchParams(window.location.hash.slice(1)).get("code") ?? "";

export function Entree() {
  const [code] = useState(codeDuLien);
  const [erreur, setErreur] = useState("");
  const [envoi, setEnvoi] = useState(false);

  async function entrer(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const champs = new FormData(e.currentTarget);
    setEnvoi(true);
    const { error } = await auth.signIn.anonymous({
      fetchOptions: {
        headers: {
          "x-code-invitation": String(champs.get("code")),
          "x-pseudo": encodeURIComponent(String(champs.get("pseudo"))),
          "x-accord": champs.get("accord") ? "oui" : "non",
        },
      },
    });
    setEnvoi(false);
    setErreur(error ? (error.message ?? (error as { erreur?: string }).erreur ?? "Entrée refusée.") : "");
  }

  return (
    <>
      <Carte titre="Rejoindre le groupe">
        <form onSubmit={entrer} className="space-y-3">
          {code ? (
            <input type="hidden" name="code" value={code} />
          ) : (
            <Champ etiquette="Code d'invitation" name="code" required autoComplete="off" autoCapitalize="characters" maxLength={20} />
          )}
          <Champ etiquette="Ton pseudo" name="pseudo" required minLength={2} maxLength={20} autoComplete="nickname" />
          <p className="text-xs text-doux">Pas besoin d'e-mail ni de mot de passe. N'écris pas ton nom de famille.</p>
          <label className="flex gap-2 text-sm">
            <input type="checkbox" name="accord" required className="mt-1 accent-or" />
            <span>
              J'ai lu la{" "}
              <a href="/confidentialite" target="_blank" className="text-or underline">page d'information</a>{" "}
              et j'accepte. Si j'ai moins de 15 ans, un de mes parents a aussi donné son accord.
            </span>
          </label>
          <Erreur message={erreur} />
          <Bouton disabled={envoi}>Entrer</Bouton>
        </form>
      </Carte>
      <Retrouver />
    </>
  );
}
