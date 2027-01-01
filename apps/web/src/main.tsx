import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Accueil } from "./Accueil";
import { ClesAcces, ConnexionAdmin, Invitations, Participants } from "./Admin";
import { api, auth } from "./client";
import { Confidentialite } from "./Confidentialite";
import { Entree } from "./Entree";
import { RappelCode } from "./Recuperation";
import "./style.css";
import { Bouton, Carte } from "./ui";

// Quitter sans code de récupération fait perdre le compte : on le dit avant.
async function quitter(enAttente: boolean) {
  const existe = !enAttente && (await api<{ existe: boolean }>("/jeu/recuperation").then((r) => r.existe, () => false));
  const message = enAttente
    ? "Ta demande sera perdue : il faudra rouvrir le lien du groupe. Quitter ?"
    : existe
      ? "Pour retrouver ton compte, il te faudra ton code de récupération. Quitter ?"
      : "Tu n'as pas de code de récupération : ton compte et tes points seront perdus. Quitter quand même ?";
  if (!window.confirm(message)) return;
  sessionStorage.removeItem("nouveau-code"); // Pas pour la personne suivante sur le même appareil.
  await auth.signOut();
}

function Attente() {
  return (
    <Carte titre="Presque arrivé">
      <p className="text-sm">Un responsable doit accepter ton arrivée. Préviens-le, puis reviens ici.</p>
      <Bouton onClick={() => window.location.reload()}>Vérifier</Bouton>
    </Carte>
  );
}

function App() {
  const { data: session, isPending } = auth.useSession();
  const pageAdmin = window.location.pathname.startsWith("/admin");
  const role = (session?.user as { role?: string } | undefined)?.role;
  const responsable = role === "admin" || role === "animateur";
  const enAttente = Boolean((session?.user as { enAttente?: boolean } | undefined)?.enAttente);
  const pageDonnees = window.location.pathname.startsWith("/confidentialite");

  // Seul l'accueil d'un joueur a besoin de toute la largeur d'un grand écran.
  const large = session && !pageAdmin && !pageDonnees;

  return (
    <main className="min-h-screen px-5 py-6">
      <div className={`mx-auto max-w-md space-y-4 ${large ? "md:max-w-2xl lg:max-w-5xl" : ""}`}>
        <h1 className="text-center text-2xl font-black tracking-tight text-or">📖 Quiz biblique</h1>
        {pageDonnees ? (
          <Confidentialite />
        ) : isPending ? (
          <p className="text-center">Chargement…</p>
        ) : pageAdmin ? (
          responsable ? (
            <>
              <Invitations />
              <Participants />
              {role === "admin" && <ClesAcces />}
            </>
          ) : (
            <ConnexionAdmin />
          )
        ) : session && enAttente ? (
          <Attente />
        ) : session ? (
          <>
            <p className="text-center text-sm">Bienvenue, <strong className="text-or-clair">{session.user.name}</strong> !</p>
            {!responsable && <RappelCode />}
            <Accueil />
          </>
        ) : (
          <Entree />
        )}
        {!pageDonnees && <a href="/confidentialite" target="_blank" className="block text-center text-sm underline">Tes données</a>}
        {session && !pageDonnees && (
          <button onClick={() => (responsable ? auth.signOut() : quitter(enAttente))} className="mx-auto block text-sm underline">
            {responsable ? "Se déconnecter" : "Quitter"}
          </button>
        )}
      </div>
    </main>
  );
}

createRoot(document.getElementById("racine")!).render(<StrictMode><App /></StrictMode>);
