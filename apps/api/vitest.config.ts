import { defineConfig } from "vitest/config";

// Les fichiers de test partagent la même base jetable : ils passent l'un après l'autre.
export default defineConfig({ test: { fileParallelism: false } });
