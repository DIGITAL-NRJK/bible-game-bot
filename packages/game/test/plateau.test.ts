import { describe, expect, it } from "vitest";
import {
  CASES, DEFIS, demarrer, estBonneReponse, estBonVerset, expirer, FIN, lancer, nouvellePartie, poser, rejoindre, repondre, suite, vuePour,
  type Enigme, type Partie,
} from "../src";

const enigme: Enigme = { cle: "q", genre: "choix", enonce: "?", choix: ["oui", "non"], reference: null, solution: "oui" };
const pile = () => 0; // le dé fait 1

function partie(): Partie {
  const p = nouvellePartie("ABCDEF", { id: "anne", pseudo: "Anne", niveau: 1 });
  rejoindre(p, { id: "boaz", pseudo: "Boaz", niveau: 3 });
  demarrer(p, "anne", 0);
  return p;
}

describe("plateau", () => {
  it("a 40 cases en spirale, le Boss au centre et les cinq défis", () => {
    expect(CASES).toHaveLength(41);
    expect(CASES[FIN]).toBe("boss");
    for (const defi of DEFIS) expect(CASES).toContain(defi);
    expect(CASES).not.toContain(undefined);
  });

  it("ne laisse jouer que le joueur dont c'est le tour", () => {
    const p = partie();
    expect(() => lancer(p, "boaz", 0, pile)).toThrow("Ce n'est pas ton tour.");
    expect(() => rejoindre(p, { id: "caleb", pseudo: "Caleb", niveau: 1 })).toThrow("déjà commencé");
  });

  it("ne montre la solution à personne avant la correction", () => {
    const p = partie();
    lancer(p, "anne", 0, pile);
    poser(p, { ...enigme, solution: "SECRET", lien: "https://exemple.test/REPONSE" }, 0);
    for (const id of ["anne", "boaz"]) expect(JSON.stringify(vuePour(p, id, 0))).not.toMatch(/SECRET|REPONSE/);
    repondre(p, "anne", "SECRET", 0);
    expect(vuePour(p, "boaz", 0).correction?.lien).toBe("https://exemple.test/REPONSE");
  });

  it("permet à un autre de reprendre une question ratée, une seule fois", () => {
    const p = partie();
    lancer(p, "anne", 0, pile);
    poser(p, enigme, 0);
    repondre(p, "anne", "non", 0);
    expect(p.phase).toBe("vol");
    expect(() => repondre(p, "anne", "oui", 0)).toThrow();
    repondre(p, "boaz", "oui", 0);
    expect(p.joueurs[1]!.case).toBe(1);
    expect(p.phase).toBe("correction");
    suite(p, 0);
    expect(p.tour).toBe(1);
  });

  it("donne la victoire avec 2 bonnes réponses sur 3 au Boss, sur trois thèmes différents", () => {
    const p = partie();
    p.joueurs[0]!.case = FIN;
    lancer(p, "anne", 0, Math.random);
    const themes = new Set([p.demande!.theme]);
    for (const reponse of ["oui", "non", "oui"]) {
      poser(p, enigme, 0);
      repondre(p, "anne", reponse, 0);
      suite(p, 0);
      if (p.demande && p.phase === "tirage") themes.add(p.demande.theme);
    }
    expect(themes.size).toBe(3);
    expect(p.phase).toBe("fini");
    expect(p.gagnant).toBe("Anne");
  });

  it("rend la main après deux erreurs au Boss", () => {
    const p = partie();
    p.joueurs[0]!.case = FIN;
    lancer(p, "anne", 0, Math.random);
    for (let i = 0; i < 2; i++) {
      poser(p, enigme, 0);
      repondre(p, "anne", "non", 0);
      suite(p, 0);
    }
    expect(p.tour).toBe(1);
    expect(p.joueurs[0]!.case).toBe(FIN);
  });

  it("passe le tour d'un joueur absent", () => {
    const p = partie();
    expirer(p, p.echeance! - 1, pile);
    expect(p.tour).toBe(0);
    expirer(p, p.echeance!, pile);
    expect(p.tour).toBe(1);
  });

  it("tolère une petite faute dans un verset, pas un verset incomplet", () => {
    const verset = "Car Dieu a tant aimé le monde qu'il a donné son Fils unique";
    expect(estBonVerset("car dieu a tant aime le monde quil a donné son fil unique", verset)).toBe(true);
    expect(estBonVerset("Car Dieu a tant aimé le monde", verset)).toBe(false);
  });
});

describe("noms proches", () => {
  const trous = (solution: string) => ({ cle: "1", genre: "trous" as const, enonce: "", reference: null, solution });

  it("ne confond pas deux noms à une lettre près", () => {
    expect(estBonneReponse(trous("Judas"), "Juda")).toBe(false);
    expect(estBonneReponse(trous("Israël"), "Ismaël")).toBe(false);
    expect(estBonneReponse(trous("Siméon"), "Simon")).toBe(false);
    expect(estBonneReponse(trous("sondes"), "sonde")).toBe(true);
    const verset = "Alors Juda dit à ses frères : Que gagnerons-nous à tuer notre frère ?";
    expect(estBonVerset(verset, verset)).toBe(true);
    expect(estBonVerset(verset.replace("Juda", "Judas"), verset)).toBe(false);
  });
});
