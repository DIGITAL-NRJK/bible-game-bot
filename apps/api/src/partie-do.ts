// Une partie de plateau = un Durable Object. Il détient les réponses et parle aux joueurs par WebSocket.
import {
  abandonnerTirage, choisir, CoupRefuse, demarrer, expirer, lancer, nouvellePartie, poser, quitterSalon,
  rejoindre, repondre, suite, vuePour, type Demande, type Enigme, type Joueur, type Partie,
} from "@quiz/game";
import { Pool } from "pg";
import { tirerEnigme } from "./enigmes";
import type { Env } from "./env";

const OUBLI_MS = 2 * 60 * 60 * 1000; // salon abandonné
const APRES_FIN_MS = 30 * 60 * 1000;

export interface Prise {
  send(message: string): void;
  close(code?: number, raison?: string): void;
  deserializeAttachment(): { id: string };
}

export interface Contexte {
  storage: {
    get<T>(cle: string): Promise<T | undefined>;
    put(cle: string, valeur: unknown): Promise<void>;
    deleteAll(): Promise<void>;
    setAlarm(quand: number): Promise<void>;
  };
  acceptWebSocket(prise: any): void;
  getWebSockets(): any[];
}

type Tirage = (demande: Demande, vues: string[]) => Promise<Enigme | null>;

const hasard = () => crypto.getRandomValues(new Uint32Array(1))[0]! / 2 ** 32;

export class PartiePlateau {
  private file: Promise<unknown> = Promise.resolve();

  constructor(
    private ctx: Contexte,
    private env: Env,
    private tirage: Tirage = async (demande, vues) => {
      const pool = new Pool({ connectionString: env.DATABASE_URL, max: 1 });
      try {
        return await tirerEnigme(pool, demande, vues);
      } finally {
        await pool.end();
      }
    },
  ) {}

  // Les messages se suivent : un tirage en base ne doit pas laisser passer un second coup entre-temps.
  private enFile<T>(travail: () => Promise<T>): Promise<T> {
    const suivant = this.file.then(travail);
    this.file = suivant.catch(() => {});
    return suivant;
  }

  private lire = () => this.ctx.storage.get<Partie>("partie");

  private async enregistrer(p: Partie) {
    if (p.phase === "tirage" && p.demande) {
      const enigme = await this.tirage(p.demande, p.vues).catch((e: Error) => (console.error(e.message), null));
      if (enigme) poser(p, enigme, Date.now());
      else abandonnerTirage(p, Date.now());
    }
    await this.ctx.storage.put("partie", p);
    await this.ctx.storage.setAlarm(p.echeance ?? Date.now() + (p.phase === "fini" ? APRES_FIN_MS : OUBLI_MS));
    for (const prise of this.ctx.getWebSockets() as Prise[]) this.envoyer(prise, p);
  }

  private envoyer(prise: Prise, p: Partie) {
    try {
      prise.send(JSON.stringify({ vue: vuePour(p, prise.deserializeAttachment().id, Date.now()) }));
    } catch {
      // Connexion déjà fermée : le joueur recevra l'état en revenant.
    }
  }

  /** Requêtes internes, envoyées par notre propre Worker après vérification de la session. */
  async fetch(requete: Request): Promise<Response> {
    const chemin = new URL(requete.url).pathname;
    const joueur = JSON.parse(decodeURIComponent(requete.headers.get("x-joueur")!)) as Pick<Joueur, "id" | "pseudo" | "niveau"> & { code: string };
    return this.enFile(async () => {
      let p = await this.lire();
      try {
        if (chemin === "/creer") {
          if (p) return Response.json({ erreur: "Code déjà pris." }, { status: 409 });
          await this.enregistrer(nouvellePartie(joueur.code, joueur));
          return Response.json({ code: joueur.code }, { status: 201 });
        }
        if (!p) return Response.json({ erreur: "Partie introuvable." }, { status: 404 });
        if (chemin === "/rejoindre") {
          rejoindre(p, joueur);
          await this.enregistrer(p);
          return Response.json({ code: p.code });
        }
        if (!p.joueurs.some((j) => j.id === joueur.id)) return Response.json({ erreur: "Tu n'es pas dans cette partie." }, { status: 403 });
        // Reprise après une absence de tous les joueurs : le chrono repart.
        if (p.echeance === null && p.phase !== "salon" && p.phase !== "fini") {
          if (p.phase !== "tirage") p.echeance = Date.now() + 60_000;
          await this.enregistrer(p);
        }
        const { 0: client, 1: serveur } = new (globalThis as any).WebSocketPair();
        serveur.serializeAttachment({ id: joueur.id });
        this.ctx.acceptWebSocket(serveur);
        this.envoyer(serveur, p);
        return new Response(null, { status: 101, webSocket: client } as ResponseInit);
      } catch (erreur) {
        if (erreur instanceof CoupRefuse) return Response.json({ erreur: erreur.message }, { status: 409 });
        throw erreur;
      }
    });
  }

  webSocketMessage(prise: Prise, brut: unknown) {
    return this.enFile(async () => {
      if (typeof brut !== "string" || brut.length > 2000) return;
      const p = await this.lire();
      if (!p) return prise.close(1000, "Partie terminée");
      const { id } = prise.deserializeAttachment();
      try {
        const m = JSON.parse(brut) as { action?: string; reponse?: unknown; defi?: unknown };
        const maintenant = Date.now();
        if (m.action === "demarrer") demarrer(p, id, maintenant);
        else if (m.action === "lancer") lancer(p, id, maintenant, hasard);
        else if (m.action === "choisir") choisir(p, id, String(m.defi));
        else if (m.action === "repondre" && typeof m.reponse === "string") repondre(p, id, m.reponse.slice(0, 1500), maintenant);
        else if (m.action === "suite" && p.joueurs[p.tour]?.id === id) suite(p, maintenant);
        else if (m.action === "quitter") quitterSalon(p, id);
        else return;
        await this.enregistrer(p);
      } catch (erreur) {
        if (erreur instanceof CoupRefuse) prise.send(JSON.stringify({ erreur: erreur.message }));
        else if (!(erreur instanceof SyntaxError)) throw erreur;
      }
    });
  }

  webSocketClose(prise: Prise) {
    try {
      prise.close(1000);
    } catch {
      // Déjà fermée.
    }
  }

  alarm() {
    return this.enFile(async () => {
      const p = await this.lire();
      if (!p) return;
      // Sans échéance de jeu, l'alarme signale une partie à effacer.
      if (p.echeance === null) {
        for (const prise of this.ctx.getWebSockets() as Prise[]) prise.close(1000, "Partie terminée");
        return this.ctx.storage.deleteAll();
      }
      if (Date.now() < p.echeance) return this.ctx.storage.setAlarm(p.echeance);
      expirer(p, Date.now(), hasard);
      // Plus personne de connecté : inutile de faire tourner les tours dans le vide.
      if (this.ctx.getWebSockets().length === 0) {
        p.echeance = null;
        await this.ctx.storage.put("partie", p);
        return this.ctx.storage.setAlarm(Date.now() + OUBLI_MS);
      }
      await this.enregistrer(p);
    });
  }
}
