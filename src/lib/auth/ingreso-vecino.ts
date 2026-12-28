import { destinoSeguro } from "./destino";
import type { ErrorIngreso } from "./errores";

/**
 * El ingreso de vecinos con Ciudadano Digital (23/12/2026): a dónde se vuelve y
 * qué se dice cuando falla. Puro: lo usan la página, los Route Handlers y los
 * tests. El personal tiene su propio ingreso (/login) y su propia sesión.
 */

export const RUTA_INGRESO_VECINO = "/tramites/ingresar";
const DESTINO_POR_DEFECTO = "/tramites";

/** Solo páginas públicas de trámites y consulta, y nunca el ingreso mismo (lo relanzaría). */
export function destinoVecino(valor: string | null | undefined): string {
  const destino = destinoSeguro(valor);
  if (!destino) return DESTINO_POR_DEFECTO;
  const ruta = destino.split("?", 1)[0] ?? "";
  if (!/^\/(?:tramites|consulta)(?:\/|$)/.test(ruta) || /^\/tramites\/ingresar(?:\/|$)/.test(ruta)) return DESTINO_POR_DEFECTO;
  return destino;
}

function conVolver(ruta: string, volver: string, extra: Record<string, string> = {}): string {
  const parametros = new URLSearchParams(extra);
  const destino = destinoVecino(volver);
  if (destino !== DESTINO_POR_DEFECTO) parametros.set("volver", destino);
  const consulta = parametros.toString();
  return consulta ? `${ruta}?${consulta}` : ruta;
}

/** La página de ingreso, con el error (un código, nunca un texto) y a dónde volver. */
export function rutaIngresoVecino(volver: string, error?: ErrorIngreso): string {
  return conVolver(RUTA_INGRESO_VECINO, volver, error ? { error } : {});
}

/** El arranque del ingreso. `limpiar`: Ciudad Digital borra antes el token que tenía guardado. */
export function rutaInicioCidituc(volver: string, limpiar = false): string {
  return conVolver("/auth/cidituc/inicio", volver, limpiar ? { limpiar: "1" } : {});
}

const REINTENTAR = "Volvé a intentar en unos minutos.";

/** Lo que puede pasar en este ingreso. El detalle técnico va al log. */
const TEXTO: Partial<Record<ErrorIngreso, string>> = {
  sin_configurar: "El ingreso con Ciudadano Digital todavía no está habilitado en este sitio.",
  token_invalido: "Ciudadano Digital no reconoció la credencial. Probá ingresar de nuevo.",
  sin_conexion: `No pudimos comunicarnos con Ciudadano Digital. ${REINTENTAR}`,
  no_disponible: `Ciudadano Digital no está respondiendo bien. ${REINTENTAR}`,
  respuesta_inesperada: `Ciudadano Digital respondió algo que no pudimos leer. ${REINTENTAR}`,
  cuenta_inactiva: "Tu cuenta de Ciudadano Digital figura dada de baja. Consultá en Ciudadano Digital.",
  state_vencido: "La solicitud de ingreso venció. Volvé a empezar desde el botón.",
  state_ausente: "El ingreso volvió incompleto. Probá de nuevo.",
  state_distinto: "Había otro ingreso en curso. Cerrá las demás pestañas y probá de nuevo.",
  sin_token: "El ingreso volvió sin credencial. Probá de nuevo.",
  error_interno: `Ciudadano Digital te reconoció, pero no pudimos abrir tu sesión. ${REINTENTAR}`,
};

/** El mensaje de un `?error=` conocido, o null: la URL no puede poner su propio texto en la pantalla. */
export function textoDeErrorVecino(valor: unknown): string | null {
  if (typeof valor !== "string" || !Object.hasOwn(TEXTO, valor)) return null;
  return TEXTO[valor as ErrorIngreso] ?? null;
}

/** Con estos errores el reintento tiene que borrar el token que guardó Ciudad Digital. */
export function reintentoLimpia(valor: unknown): boolean {
  return valor === "token_invalido" || valor === "cuenta_inactiva";
}
