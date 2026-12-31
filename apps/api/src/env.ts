export interface Limiteur {
  limit(options: { key: string }): Promise<{ success: boolean }>;
}

export interface Env {
  APP_URL: string;
  DATABASE_URL: string;
  BETTER_AUTH_SECRET: string;
  /** Jeton à usage unique pour créer le premier administrateur. */
  ADMIN_SETUP_TOKEN?: string;
  LIMITE_AUTH?: Limiteur;
  LIMITE_CODE?: Limiteur;
}
