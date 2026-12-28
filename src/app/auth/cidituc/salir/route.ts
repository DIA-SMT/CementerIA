import { NextResponse, type NextRequest } from "next/server";
import { urlDeSalida } from "@/lib/auth/cidituc/login";
import { cookieSegura, nombreCookie, opcionesBorrado } from "@/lib/auth/cookies";
import { mismoOrigen } from "@/lib/auth/red";
import { redirigirA } from "@/lib/auth/redireccion";
import { COOKIE_VECINO } from "@/lib/auth/sesion-token";
import { entorno } from "@/lib/entorno";

/**
 * POST /auth/cidituc/salir (23/12/2026): cierra la sesión del vecino acá y la
 * de Ciudad Digital en este navegador (si no, el próximo que use la computadora
 * entra como él). Ciudad Digital vuelve al inicio del sitio. No toca la sesión
 * del personal (/auth/salir). Solo POST: un GET lo dispararía un prefetch.
 */
export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!mismoOrigen(request.headers)) return new NextResponse(null, { status: 403 });
  const e = entorno();
  const respuesta = e.ciditucVecinos
    ? NextResponse.redirect(urlDeSalida(e.ciditucVecinos.loginUrl, e.ciditucVecinos.clave), 303)
    : redirigirA("/");
  respuesta.cookies.set(nombreCookie(COOKIE_VECINO, e.nodeEnv), "", opcionesBorrado(cookieSegura(request.nextUrl, e.nodeEnv)));
  respuesta.headers.set("Cache-Control", "no-store");
  return respuesta;
}
