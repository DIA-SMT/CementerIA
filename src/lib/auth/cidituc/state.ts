/**
 * La cookie que guarda el `state` mientras la persona está en el login de
 * Ciudad Digital (las direcciones de ese login están en ./login.ts).
 *
 * Sin dependencias a propósito: lo usan los Route Handlers y los tests.
 */

/**
 * Quién está ingresando. Ciudad Digital devuelve a UNA sola dirección por
 * aplicación, así que el personal y los vecinos comparten el callback
 * (23/12/2026) y esto los distingue: viaja al principio del `state`. Lo que
 * decide es el de la cookie, que ponemos nosotros, y tiene que ser idéntico al
 * que vuelve en la URL.
 */
export type Quien = "personal" | "vecino";

/**
 * Cookie del flujo: `state` + a dónde volver. httpOnly, diez minutos. En
 * producción se llama `__Host-cem_cidituc_state` (ver nombreCookie()).
 */
export const COOKIE_STATE = "cem_cidituc_state";
export const VIDA_STATE_SEG = 10 * 60;
/**
 * Solo la necesita el callback, pero va con Path=/ porque el prefijo
 * `__Host-` lo exige. Se prefirió el prefijo: un path acotado no impide que
 * otro subdominio de smt.gob.ar plante un `state` propio, y el prefijo sí.
 */
export const PATH_COOKIE_STATE = "/";

const FORMA_STATE = /^(personal|vecino)-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function nuevoState(quien: Quien): string {
  return `${quien}-${crypto.randomUUID()}`;
}

export function quienIngresa(state: string): Quien | null {
  return (FORMA_STATE.exec(state)?.[1] as Quien | undefined) ?? null;
}

/**
 * Valor de la cookie: `<state>` o `<state>.<destino en base64url>`.
 *
 * El destino viaja en la cookie y no en la URL porque el login solo nos
 * devuelve `auth` y `state`. Se codifica para que `;`, `,` o espacios de una
 * ruta con búsqueda no rompan la cookie.
 */
export function codificarFlujo(state: string, volver: string | null): string {
  return volver ? `${state}.${Buffer.from(volver, "utf8").toString("base64url")}` : state;
}

export function leerFlujo(valor: string | undefined): { state: string; quien: Quien; volver: string | null } | null {
  if (!valor) return null;
  const [state = "", destino] = valor.split(".", 2);
  const quien = quienIngresa(state);
  if (!quien) return null;
  return { state, quien, volver: destino ? Buffer.from(destino, "base64url").toString("utf8") : null };
}
