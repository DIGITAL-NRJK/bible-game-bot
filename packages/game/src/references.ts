// Les livres dans l'ordre biblique, avec leur code (celui des fichiers de apps/web/public/bible).
const LIVRES = `GEN Genèse,EXO Exode,LEV Lévitique,NUM Nombres,DEU Deutéronome,JOS Josué,JDG Juges,RUT Ruth,1SA 1 Samuel,2SA 2 Samuel,
1KI 1 Rois,2KI 2 Rois,1CH 1 Chroniques,2CH 2 Chroniques,EZR Esdras,NEH Néhémie,EST Esther,JOB Job,PSA Psaumes,PRO Proverbes,ECC Ecclésiaste,
SNG Cantique des Cantiques,ISA Ésaïe,JER Jérémie,LAM Lamentations,EZK Ézéchiel,DAN Daniel,HOS Osée,JOL Joël,AMO Amos,OBA Abdias,JON Jonas,
MIC Michée,NAM Nahum,HAB Habakuk,ZEP Sophonie,HAG Aggée,ZEC Zacharie,MAL Malachie,MAT Matthieu,MRK Marc,LUK Luc,JHN Jean,ACT Actes,
ROM Romains,1CO 1 Corinthiens,2CO 2 Corinthiens,GAL Galates,EPH Éphésiens,PHP Philippiens,COL Colossiens,1TH 1 Thessaloniciens,
2TH 2 Thessaloniciens,1TI 1 Timothée,2TI 2 Timothée,TIT Tite,PHM Philémon,HEB Hébreux,JAS Jacques,1PE 1 Pierre,2PE 2 Pierre,
1JN 1 Jean,2JN 2 Jean,3JN 3 Jean,JUD Jude,REV Apocalypse`
  .split(",")
  .map((l) => ({ code: l.trim().slice(0, 3), nom: l.trim().slice(4) }));

const ALIAS: Record<string, string> = { psaume: "PSA", cantique: "SNG" };
const simplifier = (nom: string) => nom.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/\s+/g, " ").trim();

export interface Passage {
  code: string;
  livre: string;
  chapitre: number;
  /** Versets à mettre en évidence, absents quand la référence désigne un ou plusieurs chapitres. */
  debut?: number;
  fin?: number;
}

/** « 1 Samuel 16:1-13 », « Genèse 12-22 » (on ouvre au premier chapitre)… Renvoie null si rien à afficher. */
export function lireReference(reference: string | null | undefined): Passage | null {
  const m = /^\s*((?:[123]\s*)?\p{L}[\p{L} ]*?)\s+(\d{1,3})(?:\s*:\s*(\d{1,3})(?:\s*-\s*(\d{1,3}))?)?(?!\d)/u.exec(reference ?? "");
  if (!m) return null;
  const nom = simplifier(m[1]!);
  const livre = LIVRES.find((l) => l.code === ALIAS[nom] || simplifier(l.nom) === nom);
  if (!livre) return null;
  const debut = m[3] ? Number(m[3]) : undefined;
  return { code: livre.code, livre: livre.nom, chapitre: Number(m[2]), debut, fin: debut && Number(m[4] ?? debut) };
}
