import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lireReference } from "../src/references";

const verset = (code: string, chapitre: number, n: number) =>
  (JSON.parse(readFileSync(new URL(`../../../apps/web/public/bible/${code}.json`, import.meta.url), "utf8")) as string[][])[chapitre - 1]![n - 1]!;

describe("références bibliques", () => {
  it("reconnaît les formes des questions", () => {
    expect(lireReference("Jean 3:16")).toEqual({ code: "JHN", livre: "Jean", chapitre: 3, debut: 16, fin: 16 });
    expect(lireReference("1 Jean 4:7-8")).toMatchObject({ code: "1JN", chapitre: 4, debut: 7, fin: 8 });
    expect(lireReference("Psaume 23:1")).toMatchObject({ code: "PSA", chapitre: 23 });
    expect(lireReference("Genèse 12-22")).toEqual({ code: "GEN", livre: "Genèse", chapitre: 12 });
    expect(lireReference("1 Rois 12-2 Rois 17")).toMatchObject({ code: "1KI", chapitre: 12 });
    expect(lireReference("Les Évangiles")).toBeNull();
    expect(lireReference("")).toBeNull();
  });

  it("tombe sur le bon verset du texte Segond 1910", () => {
    expect(verset("PSA", 19, 2)).toContain("Les cieux racontent la gloire de Dieu");
    expect(verset("JHN", 3, 16)).toContain("tant aimé le monde");
    expect(verset("REV", 22, 21)).toContain("grâce");
  });
});
