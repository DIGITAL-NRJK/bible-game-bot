import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Accueil } from "./Accueil";
import { ClesAcces, ConnexionAdmin, Invitations } from "./Admin";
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

  return (
    <main className="min-h-screen bg-indigo-950 px-4 py-8 text-white">
      <div className="mx-auto max-w-md space-y-4">
        <h1 className="text-center text-2xl font-extrabold">📖 Quiz biblique</h1>
        {pageDonnees ? (
          <Confidentialite />
        ) : isPending ? (
          <p className="text-center">Chargement…</p>
        ) : pageAdmin ? (
          responsable ? (
            <>
              <Invitations />
              {role === "admin" && <ClesAcces />}
            </>
          ) : (
            <ConnexionAdmin />
          )
        ) : session ? (
          <>
            <p className="text-center text-sm">Bienvenue, {session.user.name} !</p>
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
