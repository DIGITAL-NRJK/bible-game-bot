import {
  estFete, estJour, feteEnConflit, feteProgrammee, MESSAGE_FETE_MAX,
  type Fete, type FeteActive, type ReglagesFetes,
} from "@quiz/game";
import type { Pool, PoolClient } from "pg";
import { Refus, transaction } from "./jeu";

const NOMS: Record<FeteActive, string> = { "nouvel-an": "Nouvel An", paques: "Pâques", pentecote: "Pentecôte", noel: "Noël" };

/** Le choix à la main, les réglages par fête, et ce qui s'affiche aujourd'hui : une programmation passe avant la main. */
export async function lireFetes(db: Pool | PoolClient) {
  const { rows } = await db.query(
    `select (now() at time zone 'Europe/Paris')::date::text as jour,
       (select valeur from reglages_site where cle = 'fete') as manuel,
       (select valeur from reglages_site where cle = 'fetes') as reglages`,
  );
  const manuel: Fete = estFete(rows[0].manuel) ? rows[0].manuel : "aucun";
  // Écrit uniquement par enregistrerReglageFete, qui contrôle chaque champ.
  const reglages: ReglagesFetes = rows[0].reglages ? JSON.parse(rows[0].reglages) : {};
  const programme = feteProgrammee(reglages, rows[0].jour) ?? null;
  return { manuel, programme, actif: (programme ?? manuel) as Fete, reglages };
}

export async function enregistrerReglageFete(pool: Pool, fete: FeteActive, corps: unknown) {
  const { message, debut, fin } = (corps ?? {}) as Record<string, unknown>;
  if (typeof message !== "string" || message.trim().length > MESSAGE_FETE_MAX) {
    throw new Refus(`Annonce : ${MESSAGE_FETE_MAX} caractères au plus.`);
  }
  const sansDates = !debut && !fin;
  if (!sansDates && !(estJour(debut) && estJour(fin) && debut <= fin)) {
    throw new Refus("Donne les deux dates, la fin après le début, ou aucune.");
  }
  await transaction(pool, async (db) => {
    // La ligne est verrouillée : deux enregistrements simultanés ne s'écrasent pas.
    await db.query(`insert into reglages_site (cle, valeur) values ('fetes', '{}') on conflict (cle) do nothing`);
    await db.query(`select 1 from reglages_site where cle = 'fetes' for update`);
    const { reglages } = await lireFetes(db);
    if (!sansDates) {
      const autre = feteEnConflit(reglages, fete, debut as string, fin as string);
      if (autre) throw new Refus(`Ces dates chevauchent celles de « ${NOMS[autre]} ».`, 409);
    }
    reglages[fete] = { message: message.trim(), debut: sansDates ? null : (debut as string), fin: sansDates ? null : (fin as string) };
    await db.query(`update reglages_site set valeur = $1 where cle = 'fetes'`, [JSON.stringify(reglages)]);
  });
}
