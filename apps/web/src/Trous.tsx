import { Fragment } from "react";

const TROU = /_{3,}/;

/** Un verset à trous avec une case à la place de chaque mot manquant : aucun séparateur à deviner. */
export function Trous({ enonce, autoFocus }: { enonce: string; autoFocus?: boolean }) {
  return (
    <p className="text-xl font-bold leading-loose">
      {enonce.split(TROU).map((texte, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <input
              name="mot"
              aria-label={`Mot manquant ${i}`}
              required
              autoFocus={autoFocus && i === 1}
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              maxLength={60}
              className="mx-1 w-32 max-w-full rounded-lg border border-bord bg-case px-2 py-1 text-center text-base text-creme focus:border-or"
            />
          )}
          {texte}
        </Fragment>
      ))}
    </p>
  );
}

export const aDesTrous = (enonce: string) => TROU.test(enonce);
export const motsSaisis = (formulaire: HTMLFormElement) => new FormData(formulaire).getAll("mot").join(", ");
