/**
 * La configuración de la consulta a Dircem (docs/dircem.md), validada en
 * src/lib/entorno.ts. Puro y sin node:* (entorno.ts también lo lee el proxy).
 *
 * - DIRCEM_SUP_URL: la cadena de conexión que entrega Dircem en un .7z
 *   cifrado. En producción, el usuario `dia_lector`; en desarrollo,
 *   `dia_lector_demo`. Va al pooler de Supabase en modo transacción (puerto
 *   6543) y sin parámetros: el TLS lo fija el código (conexion.ts).
 * - DIA_VISITANTE_CLAVE: la clave propia de la DIA para `p_visitante`
 *   (`openssl rand -hex 32`), distinta en cada entorno. Dircem no la conoce.
 *
 * Van las dos o ninguna. Sin ellas no hay consulta: /consulta/sepulturas y
 * /api/dircem/* responden 404, y el simulador no puede usar la fuente
 * `dircem`. Los mensajes nombran la variable y la regla, nunca el valor.
 */

export interface ConfigDircem {
  url: string;
  claveVisitante: string;
  /** El usuario es `dia_lector_demo` (el acceso de prueba). */
  demo: boolean;
}

/** La clave de visitante: 64 caracteres hexadecimales (32 bytes) o más, en pares. */
export function claveVisitanteValida(claveHex: string): boolean {
  return /^(?:[0-9a-f]{2}){32,}$/i.test(claveHex);
}

export function problemasUrlDircem(valor: string): string[] {
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return ["DIRCEM_SUP_URL: no es una URL (tiene que ser postgresql://usuario:contraseña@host:6543/postgres)"];
  }
  const problemas: string[] = [];
  if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") problemas.push("DIRCEM_SUP_URL: tiene que empezar con postgresql://");
  if (url.search !== "") problemas.push("DIRCEM_SUP_URL: va sin parámetros (?…): el TLS lo fija el código");
  if (url.port !== "6543") problemas.push("DIRCEM_SUP_URL: tiene que ir al pooler en modo transacción (puerto 6543)");
  if (!/^dia_lector(_demo)?\./.test(decodeURIComponent(url.username))) {
    problemas.push("DIRCEM_SUP_URL: el usuario tiene que ser dia_lector.<proyecto> o dia_lector_demo.<proyecto>, como lo entregó Dircem");
  }
  if (!url.password) problemas.push("DIRCEM_SUP_URL: falta la contraseña");
  return problemas;
}

/** La configuración, o null si no está; `problemas` recibe lo que esté mal. */
export function leerConfigDircem(url: string | undefined, clave: string | undefined, problemas: string[]): ConfigDircem | null {
  if (!url && !clave) return null;
  if (!url || !clave) {
    problemas.push("DIRCEM_SUP_URL y DIA_VISITANTE_CLAVE: van las dos juntas (o ninguna, y no hay consulta a Dircem)");
    return null;
  }
  const deLaUrl = problemasUrlDircem(url);
  if (!claveVisitanteValida(clave)) deLaUrl.push("DIA_VISITANTE_CLAVE: tiene que ser hexadecimal de 64 caracteres o más (openssl rand -hex 32)");
  if (deLaUrl.length > 0) {
    problemas.push(...deLaUrl);
    return null;
  }
  return { url, claveVisitante: clave, demo: decodeURIComponent(new URL(url).username).startsWith("dia_lector_demo.") };
}
