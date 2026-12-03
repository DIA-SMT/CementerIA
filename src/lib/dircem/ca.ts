import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

/**
 * La CA con la que se verifica el pooler de Supabase de Dircem (TLS
 * verify-full). Es la misma "Supabase Root 2021 CA" de nuestra base: el
 * `supabase-ca.crt` que entregó Dircem es idéntico, byte a byte, a
 * certs/supabase-prod-ca-2021.crt (SHA-256 7007…F3B7, 03/12/2026). Por eso el
 * valor por defecto es ese archivo del repositorio.
 *
 * Variables (la primera que esté gana):
 *   DIRCEM_SUP_CA_PEM   el PEM (con `\n` literales, como lo deja un .env)
 *   DIRCEM_SUP_CA_FILE  la ruta del archivo, relativa al directorio de trabajo
 *
 * Aparte de DATABASE_CA_*: en desarrollo la base propia es local y sin TLS,
 * pero Dircem es siempre Supabase.
 */

export const CA_DIRCEM_POR_DEFECTO = "certs/supabase-prod-ca-2021.crt";

/** @throws si el archivo no existe o lo que hay no es un PEM. Nunca muestra el contenido. */
export function leerCaDircem(entorno: Readonly<Record<string, string | undefined>> = process.env, cwd: string = process.cwd()): string {
  const pem = entorno.DIRCEM_SUP_CA_PEM?.trim().replace(/\\n/g, "\n");
  if (pem) return exigirPem(pem, "DIRCEM_SUP_CA_PEM");
  const archivo = path.resolve(cwd, entorno.DIRCEM_SUP_CA_FILE?.trim() || CA_DIRCEM_POR_DEFECTO);
  // turbopackIgnore: la ruta es de configuración (ver src/lib/db/tls.ts).
  if (!existsSync(/*turbopackIgnore: true*/ archivo)) {
    throw new Error(`DIRCEM_SUP_CA_FILE: no existe ${archivo} (la CA de Supabase; por defecto ${CA_DIRCEM_POR_DEFECTO})`);
  }
  return exigirPem(readFileSync(/*turbopackIgnore: true*/ archivo, "utf8"), `DIRCEM_SUP_CA_FILE (${archivo})`);
}

function exigirPem(texto: string, origen: string): string {
  if (!/-----BEGIN CERTIFICATE-----[\s\S]+-----END CERTIFICATE-----/.test(texto)) {
    throw new Error(`${origen}: no es un certificado PEM (-----BEGIN CERTIFICATE----- … -----END CERTIFICATE-----)`);
  }
  return texto.endsWith("\n") ? texto : `${texto}\n`;
}
