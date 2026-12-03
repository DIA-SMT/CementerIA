import "server-only";
import { Pool } from "pg";
import { ipDeSolicitud } from "@/lib/auth/red";
import { entorno } from "@/lib/entorno";
import { log } from "@/lib/log";
import { leerCaDircem } from "./ca";
import type { Llamada, LlamarDia } from "./contrato";
import { pVisitante } from "./visitante";

/**
 * La conexión a la base de Dircem (docs/dircem.md), con el perfil que pide su
 * instructivo (§3) y que sigue el kit de referencia:
 *
 * - pooler de Supabase en modo transacción (puerto 6543), una sentencia
 *   autocontenida por llamada (sin BEGIN, SET ni tablas temporales) y sin
 *   prepared statements con nombre: `pg` solo los crea si la consulta lleva
 *   `name`, y acá nunca la lleva. Por eso no va por Prisma;
 * - TLS verify-full con la CA de Supabase (ca.ts): rejectUnauthorized y el
 *   nombre del host;
 * - pool chico (2): en la VPS hay un solo proceso; el tope real lo pone el
 *   CONNECTION LIMIT del usuario en la base (20 para dia_lector).
 *
 * `server-only`: si algo de acá llegara al navegador, el build falla.
 */

const MAXIMO_POOL = 2;

/** En desarrollo, el recargado de módulos crearía un pool nuevo en cada cambio. */
const global_ = globalThis as unknown as { poolDircem?: Pool };

function crearPool(): Pool {
  const config = entorno().dircem;
  if (!config) throw new ErrorDircem("sin_configuracion");
  const url = new URL(config.url);
  const pool = new Pool({
    host: url.hostname,
    port: Number(url.port),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: url.pathname.slice(1) || "postgres",
    ssl: { ca: leerCaDircem(), rejectUnauthorized: true, servername: url.hostname },
    max: MAXIMO_POOL,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 5_000,
    query_timeout: 5_000,
    application_name: "cementeria-dia_v1",
  });
  // Un error de una conexión ociosa no tiene que tumbar el proceso. Solo el código: el texto puede traer el usuario.
  pool.on("error", (e) => log.warn("dircem.conexion_ociosa", { codigo: codigoDeError(e) }));
  return pool;
}

function pool(): Pool {
  global_.poolDircem ??= crearPool();
  return global_.poolDircem;
}

/**
 * Error de la consulta a Dircem sin el texto original: el de `pg` puede
 * traer el usuario o el host. Solo el código (instructivo §2, regla 6).
 */
export class ErrorDircem extends Error {
  constructor(readonly codigo: string) {
    super(`dircem: ${codigo}`);
    this.name = "ErrorDircem";
  }
}

/** El código de un error, sin su texto: para los logs. */
export function codigoDeError(e: unknown): string {
  if (e instanceof ErrorDircem) return e.codigo;
  const c = (e as { code?: unknown } | null)?.code;
  return typeof c === "string" ? c.slice(0, 40) : e instanceof Error ? e.name : "desconocido";
}

/**
 * Ejecuta una función de dia_v1 y devuelve su sobre JSON. Si falla, deja una
 * línea con la operación y el código, y tira ErrorDircem.
 */
export const llamarDia: LlamarDia = async (llamada: Llamada) => {
  const operacion = /dia_v1\.(\w+)/.exec(llamada.sql)?.[1] ?? "desconocida";
  try {
    const r = await pool().query<{ r: Record<string, unknown> }>({ text: llamada.sql, values: llamada.parametros });
    const sobre = r.rows[0]?.r;
    if (!sobre || typeof sobre !== "object") throw new ErrorDircem("respuesta_vacia");
    return sobre;
  } catch (e) {
    const codigo = codigoDeError(e);
    log.error("dircem.error", { operacion, codigo });
    throw e instanceof ErrorDircem ? e : new ErrorDircem(codigo);
  }
};

/** `p_visitante` del request (la IP de nginx, nunca la que escriba el cliente). */
export function visitanteDe(headers: Headers): string {
  const config = entorno().dircem;
  if (!config) throw new ErrorDircem("sin_configuracion");
  return pVisitante(ipDeSolicitud(headers), config.claveVisitante);
}

/** ¿Está configurada la consulta? Sin ella, las rutas y la página responden 404. */
export function dircemConfigurado(): boolean {
  return entorno().dircem !== null;
}
