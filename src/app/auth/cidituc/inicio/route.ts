import { NextResponse, type NextRequest } from "next/server";
import { urlDelLogin } from "@/lib/auth/cidituc/login";
import { codificarFlujo, COOKIE_STATE, nuevoState, PATH_COOKIE_STATE, VIDA_STATE_SEG } from "@/lib/auth/cidituc/state";
import { cookieSegura, nombreCookie, opcionesCookie } from "@/lib/auth/cookies";
import { destinoVecino, rutaIngresoVecino } from "@/lib/auth/ingreso-vecino";
import { redirigirA } from "@/lib/auth/redireccion";
import { entorno } from "@/lib/entorno";

/**
 * GET /auth/cidituc/inicio (23/12/2026): arranca el ingreso de un vecino. Deja
 * el `state` en una cookie de diez minutos (protección CSRF) y manda al login
 * de Ciudad Digital. Con `?limpiar=1`, ese login borra antes el token guardado.
 * Mismas rutas que la Subasta solidaria y El San Miguelino.
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const e = entorno();
  const parametros = request.nextUrl.searchParams;
  const volver = destinoVecino(parametros.get("volver"));
  if (!e.ciditucVecinos) return redirigirA(rutaIngresoVecino(volver, "sin_configurar"));

  const state = nuevoState("vecino");
  const { loginUrl, clave } = e.ciditucVecinos;
  const respuesta = NextResponse.redirect(urlDelLogin(loginUrl, clave, state, parametros.get("limpiar") === "1"), 303);
  respuesta.cookies.set(
    nombreCookie(COOKIE_STATE, e.nodeEnv),
    codificarFlujo(state, volver),
    opcionesCookie(cookieSegura(request.nextUrl, e.nodeEnv), VIDA_STATE_SEG, PATH_COOKIE_STATE),
  );
  respuesta.headers.set("Cache-Control", "no-store");
  return respuesta;
}
