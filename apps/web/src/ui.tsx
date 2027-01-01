import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

const TONS = {
  nuit: "border-[#2c3f5e] bg-panneau",
  violet: "border-[#8d66b0] bg-linear-to-br from-[#4a2d68] to-[#2a2140]",
};

export const Carte = ({ titre, ton = "nuit", className = "", children }: { titre: string; ton?: keyof typeof TONS; className?: string; children: ReactNode }) => (
  <section className={`rounded-2xl border p-5 shadow-[0_10px_24px_#0005] ${TONS[ton]} ${className}`}>
    <Titre>{titre}</Titre>
    <div className="space-y-3">{children}</div>
  </section>
);

// Titre de section précédé d'une petite barre dorée.
export const Titre = ({ children }: { children: ReactNode }) => (
  <h2 className="mb-4 flex items-center gap-2 text-xl font-bold tracking-tight">
    <span aria-hidden className="h-5 w-1 rounded-full bg-or" />
    {children}
  </h2>
);

export const Champ = ({ etiquette, ...props }: { etiquette: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block text-sm font-medium">
    {etiquette}
    <input {...props} className="mt-1 w-full rounded-xl border border-bord bg-case px-3 py-2.5 text-base text-creme placeholder:text-doux/60" />
  </label>
);

export const Bouton = ({ secondaire, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { secondaire?: boolean }) => (
  <button
    {...props}
    className={`w-full rounded-xl px-4 py-3 font-bold transition active:scale-[.985] disabled:opacity-50 ${
      secondaire ? "border border-bord bg-case text-creme hover:border-or" : "bg-or text-encre hover:bg-or-clair"
    }`}
  />
);

export const Erreur = ({ message }: { message: string }) =>
  message ? <p role="alert" className="rounded-xl border border-red-400/50 bg-red-950/60 p-3 text-sm text-red-100">{message}</p> : null;
