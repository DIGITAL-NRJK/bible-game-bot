import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Accueil } from "./Accueil";
import { ClesAcces, ConnexionAdmin, Invitations, Participants } from "./Admin";
import { auth } from "./client";
import { Confidentialite } from "./Confidentialite";
import { Entree } from "./Entree";
import "./style.css";
import { Carte } from "./ui";

function App() {
  const { data: session, isPending } = auth.useSession();
  const pageAdmin = window.location.pathname.startsWith("/admin");
  const role = (session?.user as { role?: string } | undefined)?.role;
  const responsable = role === "admin" || role === "animateur";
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
        ) : session ? (
          <>
            <p className="text-center text-sm">Bienvenue, <strong className="text-or-clair">{session.user.name}</strong> !</p>
            <Accueil />
          </>
        ) : (
          <Entree />
        )}
        {!pageDonnees && <a href="/confidentialite" target="_blank" className="block text-center text-sm underline">Tes données</a>}
        {session && !pageDonnees && (
          <button onClick={() => auth.signOut()} className="mx-auto block text-sm underline">
            {responsable ? "Se déconnecter" : "Quitter (pour revenir, rouvre le lien du groupe)"}
          </button>
        )}
      </div>
    </main>
  );
}

createRoot(document.getElementById("racine")!).render(<StrictMode><App /></StrictMode>);
