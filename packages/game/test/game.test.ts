import { describe, expect, it } from "vitest";
import { calculerPoints, estBonneDevinette, estBonneMemorisation, normaliserPseudo, titrePour } from "../src";

describe("règles du jeu", () => {
  it("donne plus de points aux réponses rapides", () => {
    expect(calculerPoints(1000, 2)).toBe(40);
    expect(calculerPoints(20000, 2)).toBe(8);
    expect(titrePour(1000)).toBe("⚔️ Sacrificateur");
  });
  it("refuse les listes de réponses", () => {
    expect(estBonneDevinette("Moïse Jonas David", "Jonas")).toBe(false);
    expect(estBonneDevinette("C'est Jonas !", "Jonas")).toBe(true);
    expect(estBonneMemorisation("unique monde", "monde,unique")).toBe(true);
    expect(estBonneMemorisation("monde ciel unique", "monde,unique")).toBe(false);
  });
  it("filtre les pseudos", () => {
    expect(normaliserPseudo("  Élie   75 ")).toBe("Élie 75");
    expect(normaliserPseudo("<script>")).toBeNull();
    expect(normaliserPseudo("a")).toBeNull();
  });
});
