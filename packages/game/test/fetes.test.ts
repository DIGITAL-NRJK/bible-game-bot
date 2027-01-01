import { describe, expect, it } from "vitest";
import { estJour, feteEnConflit, feteProgrammee, PASSAGES_FETE, type ReglagesFetes } from "../src/fetes";

describe("fêtes", () => {
  const reglages: ReglagesFetes = { noel: { message: "", debut: "2027-12-20", fin: "2027-12-26" } };

  it("allume la fête programmée, bornes comprises", () => {
    expect(feteProgrammee(reglages, "2027-12-19")).toBeUndefined();
    expect(feteProgrammee(reglages, "2027-12-20")).toBe("noel");
    expect(feteProgrammee(reglages, "2027-12-26")).toBe("noel");
    expect(feteProgrammee(reglages, "2027-12-27")).toBeUndefined();
  });

  it("repère deux périodes qui se chevauchent", () => {
    expect(feteEnConflit(reglages, "nouvel-an", "2027-12-26", "2028-01-02")).toBe("noel");
    expect(feteEnConflit(reglages, "nouvel-an", "2027-12-27", "2028-01-02")).toBeUndefined();
    expect(feteEnConflit(reglages, "noel", "2027-12-21", "2027-12-22")).toBeUndefined();
  });

  it("refuse les dates impossibles", () => {
    expect(estJour("2027-03-28")).toBe(true);
    expect(estJour("2027-02-30")).toBe(false);
    expect(estJour("28/03/2027")).toBe(false);
  });

  it("ne confond pas les chapitres", () => {
    const noel = new RegExp(PASSAGES_FETE.noel);
    expect(noel.test("Luc 2:16")).toBe(true);
    expect(noel.test("Luc 23:4")).toBe(false);
    expect(new RegExp(PASSAGES_FETE.paques).test("1 Jean 20:1")).toBe(false);
  });
});
