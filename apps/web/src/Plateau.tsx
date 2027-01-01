import { CASES, DEFIS, MIN_JOUEURS, type Defi, type TypeCase, type Vue } from "@quiz/game";
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "./client";
import { Comparaison } from "./Comparaison";
import { LirePassage } from "./Passage";
import { aDesTrous, motsSaisis, Trous } from "./Trous";
import { Bouton, Carte, Champ, Erreur } from "./ui";

const NIVEAUX = ["Facile", "Moyen", "Difficile"];
const MARGE_MS = 1500;
const CASE: Record<TypeCase, { nom: string; signe: string; fond: string }> = {
  depart: { nom: "Départ", signe: "🚩", fond: "bg-creme" },
  par_coeur: { nom: "Par cœur", signe: "✍️", fond: "bg-rose-300" },
  ordre: { nom: "Dans l'ordre", signe: "🔢", fond: "bg-amber-300" },
  qui_a_dit: { nom: "Qui a dit ?", signe: "💬", fond: "bg-emerald-300" },
  qui_suis_je: { nom: "Qui suis-je ?", signe: "🕵️", fond: "bg-sky-300" },
  qcm: { nom: "Question", signe: "❓", fond: "bg-violet-300" },
  malus: { nom: "Malus", signe: "⚡", fond: "bg-slate-700" },
  joker: { nom: "Joker", signe: "⭐", fond: "bg-gradient-to-br from-rose-300 via-amber-200 to-sky-300" },
  boss: { nom: "Boss Final", signe: "👑", fond: "bg-linear-to-br from-or-clair to-or" },
};
const THEMES = { theologie: "Théologie", "histoire-eglise": "Histoire de l'Église", "peres-eglise": "Pères de l'Église" };
const PIONS = ["bg-red-600", "bg-blue-600", "bg-green-600", "bg-yellow-400", "bg-fuchsia-600", "bg-neutral-900"];

// Position de chaque case sur la grille 7 × 7, en spirale vers le centre.
const SPIRALE = (() => {
  const cases: [number, number][] = [];
  let [haut, bas, gauche, droite] = [0, 6, 0, 6];
  while (cases.length < CASES.length - 1) {
    for (let c = gauche; c <= droite; c++) cases.push([haut, c]);
    haut++;
    for (let l = haut; l <= bas; l++) cases.push([l, droite]);
    droite--;
    for (let c = droite; c >= gauche; c--) cases.push([bas, c]);
    bas--;
    for (let l = bas; l >= haut; l--) cases.push([l, gauche]);
    gauche++;
  }
  return cases.slice(0, CASES.length - 1);
})();

const Pion = ({ index }: { index: number }) => (
  <span className={`inline-block h-3 w-3 shrink-0 rounded-full border border-white ${PIONS[index]}`} />
);

// Seul GotQuestions sort de l'appli. L'adresse est recomposée à partir d'un début fixe, jamais reprise telle quelle.
const ARTICLES = "https://www.gotquestions.org/";

function Lecture({ url }: { url: string | null }) {
  if (!url?.startsWith(ARTICLES)) return null;
  return <a href={`${ARTICLES}${url.slice(ARTICLES.length)}`} target="_blank" rel="noopener noreferrer" className="block text-sm text-or underline">Pour aller plus loin (GotQuestions)</a>;
}

function Grille({ vue }: { vue: Vue }) {
  return (
    <div className="grid aspect-square grid-cols-7 grid-rows-7 gap-1 rounded-2xl border border-bord bg-panneau p-1.5" role="img" aria-label="Plateau en spirale">
      {CASES.map((type, i) => {
        const [ligne, colonne] = SPIRALE[i] ?? [2, 2];
        const taille = type === "boss" ? 3 : 1;
        return (
          <div
            key={i}
            title={CASE[type].nom}
            style={{ gridRow: `${ligne + 1} / span ${taille}`, gridColumn: `${colonne + 1} / span ${taille}` }}
            className={`relative flex flex-col items-center justify-center rounded-md text-base text-encre ${CASE[type].fond}`}
          >
            <span className={type === "boss" ? "text-4xl" : ""}>{CASE[type].signe}</span>
            {type === "boss" && <span className="text-xs font-bold">Boss Final</span>}
            <span className="absolute bottom-0.5 flex flex-wrap justify-center gap-px">
              {vue.joueurs.map((j, n) => j.case === i && <Pion key={j.id} index={n} />)}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ARanger({ choix, valider }: { choix: string[]; valider: (reponse: string) => void }) {
  const [ordre, setOrdre] = useState<string[]>([]);
  return (
    <div className="space-y-2">
      <p className="text-sm">Touche-les dans l'ordre. Touche un élément placé pour le retirer.</p>
      <ol className="min-h-6 list-decimal pl-5 text-sm font-semibold">
        {ordre.map((x) => (
          <li key={x}><button onClick={() => setOrdre(ordre.filter((y) => y !== x))}>{x} ✕</button></li>
        ))}
      </ol>
      <div className="flex flex-wrap gap-2">
        {choix.filter((x) => !ordre.includes(x)).map((x) => (
          <button key={x} onClick={() => setOrdre([...ordre, x])} className="rounded-xl border border-bord bg-case px-3 py-2 text-sm font-semibold hover:border-or">{x}</button>
        ))}
      </div>
      <Bouton disabled={ordre.length !== choix.length} onClick={() => valider(JSON.stringify(ordre))}>Valider</Bouton>
    </div>
  );
}

function Enigme({ vue, envoyer }: { vue: Vue; envoyer: (m: object) => void }) {
  const e = vue.enigme!;
  const repondre = (reponse: string) => envoyer({ action: "repondre", reponse });
  const actif = vue.joueurs[vue.tour]!;
  const aMoi = vue.phase === "question" ? actif.id === vue.moi : vue.phase === "vol" && actif.id !== vue.moi && !vue.a_deja_tente;

  // Les indices arrivent un à un.
  const [indices, setIndices] = useState(1);
  useEffect(() => {
    const minuterie = setInterval(() => setIndices((n) => n + 1), 8000);
    return () => clearInterval(minuterie);
  }, []);

  const aTrous = e.genre === "trous" && aDesTrous(e.enonce);
  const saisie = (f: HTMLFormElement) => (aTrous ? motsSaisis(f) : String(new FormData(f).get("reponse")));
  function taper(evenement: FormEvent<HTMLFormElement>) {
    evenement.preventDefault();
    repondre(saisie(evenement.currentTarget));
  }

  // Juste avant la fin, ce qui est déjà écrit est envoyé : oublier « Valider » ne fait pas perdre la réponse.
  // La marge laisse au message le temps d'arriver, car c'est le serveur qui clôt le tour.
  const formulaire = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (!aMoi || vue.restant_ms === null) return;
    const minuterie = setTimeout(() => {
      const f = formulaire.current;
      if (f && [...new FormData(f).values()].some((v) => String(v).trim())) repondre(saisie(f));
    }, Math.max(0, vue.restant_ms - MARGE_MS));
    return () => clearTimeout(minuterie);
  }, [aMoi, vue.restant_ms]);

  return (
    <div className="space-y-3">
      {e.genre === "trous" && <p className="text-sm text-doux">{e.reference} : complète le verset.</p>}
      {!(aTrous && aMoi) && <p className="font-medium">{e.enonce}</p>}
      {e.indices && (
        <ul className="list-disc pl-5 text-sm">
          {e.indices.slice(0, indices).map((x) => <li key={x}>{x}</li>)}
        </ul>
      )}
      {!aMoi ? (
        <p className="text-sm text-doux">
          {vue.phase === "question" ? `${actif.pseudo} répond. Suis bien : tu pourras reprendre la question.` : "Les autres tentent de reprendre la question."}
        </p>
      ) : e.genre === "ordre" ? (
        <ARanger choix={e.choix!} valider={repondre} />
      ) : e.choix ? (
        e.choix.map((x) => <Bouton key={x} secondaire onClick={() => repondre(x)}>{x}</Bouton>)
      ) : (
        <form ref={formulaire} onSubmit={taper} className="space-y-3">
          {aTrous ? (
            <Trous enonce={e.enonce} />
          ) : e.genre === "verset" ? (
            <label className="block text-sm font-medium">
              Le verset
              <textarea name="reponse" required rows={5} maxLength={1500} className="mt-1 w-full rounded-xl border border-bord bg-case px-3 py-2.5 text-base text-creme" />
            </label>
          ) : (
            <Champ etiquette="Ta réponse" name="reponse" required autoComplete="off" maxLength={500} />
          )}
          <Bouton>Valider</Bouton>
        </form>
      )}
    </div>
  );
}

function Chrono({ restant }: { restant: number }) {
  const [secondes, setSecondes] = useState(Math.ceil(restant / 1000));
  useEffect(() => {
    const minuterie = setInterval(() => setSecondes((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(minuterie);
  }, []);
  return <p className="text-right text-sm font-bold">⏱ {secondes} s</p>;
}

function Tour({ vue, envoyer }: { vue: Vue; envoyer: (m: object) => void }) {
  const actif = vue.joueurs[vue.tour]!;
  const aMoi = actif.id === vue.moi;
  const titre = vue.phase === "fini" ? "Partie terminée" : vue.phase === "vol" && !aMoi && !vue.a_deja_tente ? "À toi de tenter" : aMoi && vue.phase !== "vol" ? "À toi de jouer" : `Au tour de ${actif.pseudo}`;
  const boss = vue.boss && `Boss Final, question ${vue.boss.rang + 1} : ${THEMES[vue.boss.theme]} (${vue.boss.justes} juste${vue.boss.justes > 1 ? "s" : ""}, il en faut 2)`;

  return (
    <Carte titre={titre}>
      {vue.restant_ms !== null && <Chrono key={`${vue.phase}-${vue.tour}`} restant={vue.restant_ms} />}
      {boss && <p className="text-sm font-bold text-or">{boss}</p>}
      {vue.phase === "lancer" &&
        (aMoi ? (
          <Bouton onClick={() => envoyer({ action: "lancer" })}>{actif.case === CASES.length - 1 ? "Affronter le Boss Final" : "Lancer le dé 🎲"}</Bouton>
        ) : (
          <p className="text-sm">On attend le dé.</p>
        ))}
      {vue.phase === "joker" &&
        (aMoi ? (
          DEFIS.map((d: Defi) => <Bouton key={d} secondaire onClick={() => envoyer({ action: "choisir", defi: d })}>{CASE[d].signe} {CASE[d].nom}</Bouton>)
        ) : (
          <p className="text-sm">{actif.pseudo} choisit son défi.</p>
        ))}
      {vue.enigme && (vue.phase === "question" || vue.phase === "vol") && (
        <>
          {vue.defi && !vue.boss && <p className="text-sm font-bold">{CASE[vue.defi].signe} {CASE[vue.defi].nom}</p>}
          {vue.phase === "vol" && <p className="rounded-xl border border-or/50 bg-case p-2 text-sm text-or-clair">Raté ! Le premier qui répond juste avance d'une case.</p>}
          <Enigme key={vue.enigme.enonce} vue={vue} envoyer={envoyer} />
        </>
      )}
      {vue.correction && (
        <div className="space-y-2" role="status">
          <p className="font-bold">{vue.correction.juste ? "Bravo !" : vue.correction.vol ? `${vue.correction.vol} reprend la question.` : "Raté."}</p>
          <Comparaison
            bonne={vue.correction.solution}
            donnees={(vue.correction.reponses ?? []).map((r, i) => ({
              qui: r.id === vue.moi ? "Ta réponse" : `Réponse de ${r.pseudo}`,
              texte: r.texte,
              // Seul le dernier à répondre peut avoir eu juste.
              juste: i === vue.correction!.reponses.length - 1 && (vue.correction!.juste || vue.correction!.vol !== null),
            }))}
          />
          {vue.correction.reference && <p className="text-sm">📖 {vue.correction.reference}</p>}
          <Lecture url={vue.correction.lien} />
          {aMoi && <Bouton onClick={() => envoyer({ action: "suite" })}>Continuer</Bouton>}
        </div>
      )}
      <LirePassage reference={vue.correction?.reference} />
      {vue.phase === "fini" && <p className="text-center text-2xl font-extrabold">👑 {vue.gagnant} gagne !</p>}
      {vue.journal[0] && <p className="text-xs text-doux">{vue.journal[0]}</p>}
    </Carte>
  );
}

function Salle({ code, quitter }: { code: string; quitter: () => void }) {
  const [vue, setVue] = useState<Vue | null>(null);
  const [erreur, setErreur] = useState("");
  const prise = useRef<WebSocket | null>(null);

  useEffect(() => {
    let fini = false;
    let essais = 0;
    let relance: ReturnType<typeof setTimeout>;
    const ouvrir = () => {
      const ws = new WebSocket(`${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/api/plateau/${code}/ws`);
      prise.current = ws;
      ws.onmessage = (m) => {
        const recu = JSON.parse(m.data as string) as { vue?: Vue; erreur?: string };
        essais = 0;
        setErreur(recu.erreur ?? "");
        if (recu.vue) setVue(recu.vue);
      };
      ws.onclose = () => {
        if (fini) return;
        if (++essais > 5) return setErreur("Connexion perdue. La partie est peut-être terminée.");
        setErreur("Reconnexion…");
        relance = setTimeout(ouvrir, 2000);
      };
    };
    ouvrir();
    return () => {
      fini = true;
      clearTimeout(relance);
      prise.current?.close();
    };
  }, [code]);

  const envoyer = useCallback((message: object) => {
    if (prise.current?.readyState === WebSocket.OPEN) prise.current.send(JSON.stringify(message));
  }, []);

  function sortir() {
    envoyer({ action: "quitter" });
    quitter();
  }

  const enJeu = vue !== null && vue.phase !== "salon";
  return (
    <div className="@container">
      <div className={enJeu ? "grid items-start gap-4 @3xl:grid-cols-2" : "mx-auto max-w-xl space-y-4"}>
      {enJeu && <Grille vue={vue} />}
      <div className="space-y-4">
      <Erreur message={erreur} />
      {!vue ? (
        <Carte titre="Plateau"><p>Connexion…</p></Carte>
      ) : vue.phase === "salon" ? (
        <Carte titre="En attente des joueurs">
          <p className="text-center text-sm">Code de la partie</p>
          <p className="text-center font-mono text-3xl font-extrabold tracking-widest">{vue.code}</p>
          <a
            className="block text-center text-sm text-or underline"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(`Rejoins ma partie sur le Quiz biblique ! Code : ${vue.code} ${location.origin}`)}`}
          >
            Envoyer le code sur WhatsApp
          </a>
          {vue.hote === vue.moi ? (
            <Bouton disabled={vue.joueurs.length < MIN_JOUEURS} onClick={() => envoyer({ action: "demarrer" })}>Commencer la partie</Bouton>
          ) : (
            <p className="text-center text-sm">Le créateur va lancer la partie.</p>
          )}
        </Carte>
      ) : (
        <Tour vue={vue} envoyer={envoyer} />
      )}
      {vue && (
        <ul className="space-y-1 rounded-2xl border border-bord bg-panneau p-3 text-sm">
          {vue.joueurs.map((j, n) => (
            <li key={j.id} className="flex items-center gap-2">
              <Pion index={n} />
              <span className="flex-1">{j.pseudo}{j.id === vue.moi ? " (toi)" : ""}</span>
              <span>{NIVEAUX[j.niveau - 1]}{vue.phase === "salon" ? "" : `, case ${j.case}`}</span>
            </li>
          ))}
        </ul>
      )}
      <button onClick={sortir} className="mx-auto block text-sm underline">Quitter la partie</button>
      </div>
      </div>
    </div>
  );
}

const MEMOIRE = "plateau";

export function Plateau() {
  const [code, setCode] = useState(() => sessionStorage.getItem(MEMOIRE));
  const [erreur, setErreur] = useState("");

  function entrer(nouveau: string | null) {
    if (nouveau) sessionStorage.setItem(MEMOIRE, nouveau);
    else sessionStorage.removeItem(MEMOIRE);
    setCode(nouveau);
  }

  async function valider(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const bouton = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement;
    const champs = new FormData(e.currentTarget);
    const saisi = String(champs.get("code") ?? "").trim().toUpperCase();
    setErreur("");
    if (bouton.value === "rejoindre" && !saisi) return setErreur("Écris le code de la partie.");
    try {
      const chemin = bouton.value === "rejoindre" ? `/jeu/plateau/${encodeURIComponent(saisi)}/rejoindre` : "/jeu/plateau";
      const recu = await api<{ code: string }>(chemin, { method: "POST", body: JSON.stringify({ niveau: Number(champs.get("niveau")) }) });
      entrer(recu.code);
    } catch (e) {
      setErreur((e as Error).message);
    }
  }

  if (code) return <Salle code={code} quitter={() => entrer(null)} />;
  return (
    <div className="mx-auto max-w-xl">
      <Carte titre="La Traversée">
        <p className="text-sm">Un jeu de plateau de quiz, de 2 à 6 joueurs, jusqu'au Boss Final.</p>
        <form onSubmit={(e) => void valider(e)} className="space-y-3">
          <label className="block text-sm font-medium">
            Ton niveau
            <select name="niveau" className="mt-1 w-full rounded-xl border border-bord bg-case px-3 py-2.5 text-base text-creme">
              {NIVEAUX.map((nom, i) => <option key={nom} value={i + 1}>{nom}</option>)}
            </select>
          </label>
          <Bouton name="action" value="creer">Créer une partie</Bouton>
          <Champ etiquette="Ou rejoins avec un code" name="code" maxLength={6} autoComplete="off" />
          <Bouton secondaire name="action" value="rejoindre">Rejoindre</Bouton>
          <Erreur message={erreur} />
        </form>
      </Carte>
    </div>
  );
}
