import { NextResponse, type NextRequest } from "next/server";
import { urlDelLogin } from "@/lib/auth/cidituc/login";
import { codificarFlujo, COOKIE_STATE, nuevoState, PATH_COOKIE_STATE, VIDA_STATE_SEG } from "@/lib/auth/cidituc/state";
import { cookieSegura, nombreCookie, opcionesCookie } from "@/lib/auth/cookies";
import { destinoSeguro, rutaDeLogin } from "@/lib/auth/destino";
import { redirigirA } from "@/lib/auth/redireccion";
import { entorno } from "@/lib/entorno";

/**
 * GET /auth/ingresar: el botón "Ingresar con CIDITuc" de /login, para el
 * PERSONAL (los vecinos: /auth/cidituc/inicio).
 *
 * Guarda el `state` en una cookie de diez minutos (protección CSRF: sin él,
 * cualquiera podría empujarle a otro un token propio en el callback y dejarlo
 * trabajando con una cuenta ajena) y manda al login de Ciudad Digital. Es un
 * Route Handler porque una página no puede escribir cookies.
 *
 * Siempre pide la contraseña (23/12/2026): el login guarda el token en el
 * navegador, y en una computadora compartida de la oficina el siguiente
 * entraría, y firmaría movimientos, con la cuenta del anterior.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const e = entorno();
  const volver = destinoSeguro(request.nextUrl.searchParams.get("volver"));
  if (!e.cidituc) return redirigirA(rutaDeLogin(volver, "sin_configurar"));

  const state = nuevoState("personal");
  const respuesta = NextResponse.redirect(urlDelLogin(e.cidituc.loginUrl, e.cidituc.clave, state, true), 303);
  respuesta.cookies.set(
    nombreCookie(COOKIE_STATE, e.nodeEnv),
    codificarFlujo(state, volver),
    opcionesCookie(cookieSegura(request.nextUrl, e.nodeEnv), VIDA_STATE_SEG, PATH_COOKIE_STATE),
  );
  respuesta.headers.set("Cache-Control", "no-store");
  return respuesta;
}
