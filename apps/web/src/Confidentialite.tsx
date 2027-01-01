import { useEffect, useState, type ReactNode } from "react";
import { api } from "./client";
import { Carte } from "./ui";

const Partie = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <div className="space-y-2 text-sm">
    <h3 className="font-bold">{titre}</h3>
    {children}
  </div>
);

export function Confidentialite() {
  const [email, setEmail] = useState<string | null>(null);
  useEffect(() => void api<{ email: string | null }>("/contact").then((r) => setEmail(r.email), () => {}), []);
  const contact = email ? <a href={`mailto:${email}`} className="text-or underline">{email}</a> : "un responsable du quiz";

  return (
    <Carte titre="Tes données">
      <Partie titre="Qui est responsable ?">
        <p>Le quiz biblique est proposé gratuitement aux jeunes et aux membres de Fireplace. Le responsable des données est Khenny.</p>
        <p>Contact : {contact}.</p>
      </Partie>
      <Partie titre="Ce que nous enregistrons">
        <ul className="list-disc space-y-1 pl-5">
          <li>Ton pseudo, pour t'afficher dans le jeu. Ne mets pas ton nom de famille.</li>
          <li>La date à laquelle tu as donné ton accord.</li>
          <li>Tes parties, tes points, tes défis et tes réglages de jeu.</li>
          <li>Le groupe dont tu as utilisé le lien (ou celui qu'un responsable t'attribue), et le nombre de places utilisées sur chaque lien.</li>
          <li>Si tu en crées un, une empreinte illisible de ton code de récupération (jamais le code lui-même).</li>
          <li>Ton adresse IP et ton type de navigateur, pour la sécurité de la connexion.</li>
          <li>Un cookie de connexion (6 mois), pour te reconnaître quand tu reviens.</li>
        </ul>
        <p>Nous ne demandons ni e-mail, ni mot de passe, ni date de naissance aux joueurs. Il n'y a ni publicité ni traceur publicitaire.</p>
        <p>
          Participer à un quiz organisé par une église peut révéler des convictions religieuses. La loi protège
          particulièrement ces informations, et nous te demandons donc ton accord.
        </p>
      </Partie>
      <Partie titre="Qui y a accès ?">
        <p>Les responsables du quiz, et nos prestataires techniques : Cloudflare (site) et Neon (base de données, à Francfort).</p>
        <p>Nous ne vendons ni ne communiquons tes données à personne d'autre.</p>
      </Partie>
      <Partie titre="Ce que les autres joueurs voient">
        <p>Ton pseudo, pour te défier, et tes points dans les classements. Ton adversaire voit ton score à la fin d'un défi. Il n'y a aucun message entre joueurs.</p>
        <p>Dans « Réglages », tu peux refuser les défis et ne pas apparaître dans les classements.</p>
      </Partie>
      <Partie titre="Combien de temps ?">
        <p>Ton compte est supprimé après 12 mois sans connexion, ou plus tôt si tu le demandes.</p>
      </Partie>
      <Partie titre="Tes droits">
        <p>
          Tu peux demander à voir, corriger ou effacer tes données, et retirer ton accord à tout moment, en écrivant à{" "}
          {contact}. Si la réponse ne te convient pas, tu peux saisir la{" "}
          <a href="https://www.cnil.fr" className="text-or underline">CNIL</a>.
        </p>
      </Partie>
    </Carte>
  );
}
