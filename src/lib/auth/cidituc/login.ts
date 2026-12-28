/**
 * Las direcciones del login de Ciudad Digital (repo `cidituc`,
 * ciudaddigital.smt.gob.ar), por donde ingresan el personal y los vecinos
 * (23/12/2026). Es el mismo esquema de la Subasta solidaria y El San Miguelino.
 * No es el derivador (cidituc.smt.gob.ar), que el equipo de Cidituc da de baja.
 *
 * Ese login guarda el token en el navegador y no lo borra al devolver a la
 * persona: quien ya entró vuelve sin poner la contraseña. Por eso hay dos
 * direcciones con `?logout=1`, que el sitio lee ANTES del `#` y borra el token:
 * el reintento (si quedó guardado uno vencido, volvería una y otra vez) y la
 * salida (si no, en una computadora compartida el próximo entra como el
 * anterior).
 *
 * El `#` es obligatorio (HashRouter) y lo pone el código: en un .env sin
 * comillas abre comentario. Lo que la variable traiga después del origen se
 * descarta.
 */
export function urlDelLogin(base: string, clave: string, state: string, limpiar = false): string {
  const url = new URL("/", base);
  if (limpiar) url.searchParams.set("logout", "1");
  url.hash = `/login?${new URLSearchParams({ next: clave, state })}`;
  return url.toString();
}

/** Cierra la sesión de Ciudad Digital en este navegador; con `salir=1` el login devuelve al inicio de CementerIA. */
export function urlDeSalida(base: string, clave: string): string {
  const url = new URL("/", base);
  url.searchParams.set("logout", "1");
  url.hash = `/login?${new URLSearchParams({ next: clave, salir: "1" })}`;
  return url.toString();
}
