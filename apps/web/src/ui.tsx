import type { ButtonHTMLAttributes, InputHTMLAttributes, ReactNode } from "react";

export const Carte = ({ titre, children }: { titre: string; children: ReactNode }) => (
  <section className="rounded-2xl bg-white p-5 text-slate-900 shadow-xl">
    <h2 className="mb-4 text-lg font-bold">{titre}</h2>
    <div className="space-y-3">{children}</div>
  </section>
);

export const Champ = ({ etiquette, ...props }: { etiquette: string } & InputHTMLAttributes<HTMLInputElement>) => (
  <label className="block text-sm font-medium">
    {etiquette}
    <input {...props} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-base" />
  </label>
);

export const Bouton = (props: ButtonHTMLAttributes<HTMLButtonElement>) => (
  <button {...props} className="w-full rounded-lg bg-indigo-700 px-4 py-2.5 font-semibold text-white hover:bg-indigo-800 disabled:opacity-50" />
);

export const Erreur = ({ message }: { message: string }) =>
  message ? <p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-800">{message}</p> : null;
