import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

/** Read a required setting, so a missing one is reported by name. */
export function setting(name: string, fallback?: string): string {
  const value = process.env[name] || fallback;
  if (!value) throw new Error(`Set ${name} in the environment or in .env (see .env.example)`);
  return value;
}
