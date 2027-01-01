export interface Limiteur {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  APP_URL: string;
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  /** Jeton à usage unique pour créer le premier administrateur. */
  ADMIN_SETUP_TOKEN?: string;
  /** Adresse de contact affichée sur la page d'information. En secret : le dépôt est public. */
  CONTACT_EMAIL?: string;
  LIMITE_AUTH?: Limiteur;
  LIMITE_CODE?: Limiteur;
  /** Les parties de plateau en cours. */
  PLATEAU?: { idFromName(nom: string): unknown; get(id: unknown): { fetch(requete: Request): Promise<Response> } };
}
