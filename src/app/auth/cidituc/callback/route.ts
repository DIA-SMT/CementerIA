import type { NextRequest, NextResponse } from "next/server";
import { nombreDePersona } from "@/lib/auth/cidituc/nombre";
import { COOKIE_STATE, leerFlujo, PATH_COOKIE_STATE, quienIngresa } from "@/lib/auth/cidituc/state";
import { RUTA_AUTH_STATUS, RUTA_AUTH_STATUS_VECINOS, validarTokenCidituc, type PersonaCidituc } from "@/lib/auth/cidituc/validar";
import { cookieSegura, nombreCookie, opcionesBorrado, opcionesCookie } from "@/lib/auth/cookies";
import { destinoSeguro, rutaDeLogin } from "@/lib/auth/destino";
import type { ErrorIngreso } from "@/lib/auth/errores";
import { ingresarConCidituc } from "@/lib/auth/ingreso";
import { destinoVecino, rutaIngresoVecino } from "@/lib/auth/ingreso-vecino";
import { ipDeSolicitud } from "@/lib/auth/red";
import { redirigirA } from "@/lib/auth/redireccion";
import { dependenciasIngreso } from "@/lib/auth/sesion";
import {
  COOKIE_SESION,
  COOKIE_SIN_ACCESO,
  COOKIE_VECINO,
  emitirSesion,
  firmarSinAcceso,
  firmarVecino,
  segundosAhora,
  VIDA_SIN_ACCESO_SEG,
  VIDA_VECINO_SEG,
} from "@/lib/auth/sesion-token";
import { inicioPara } from "@/lib/dominio/navegacion";
import { entorno } from "@/lib/entorno";
import { log, resumenError } from "@/lib/log";

/**
 * GET /auth/cidituc/callback?auth=<token>&state=<state>: la vuelta desde el
 * login de Ciudad Digital, del personal y de los vecinos. Esta URL es la
 * anotada para `cementeria` en ese login (repo `cidituc`,
 * src/routes/PrivateRoute.jsx): cambiarla acá sin cambiarla allá rompe los dos.
 *
 * - Personal: valida contra /usuarios/authStatusIA (solo empleados), busca su
 *   CUIL en `usuarios` y emite `cem_sesion`. Sin alta, /sin-acceso.
 * - Vecino: valida contra /usuarios/authStatus y emite `cem_vecino`. No escribe
 *   en la base y nunca da acceso al panel.
 *
 * Todas las salidas son redirecciones 303 a una URL limpia: el token no queda
 * en la barra de direcciones, el historial ni un Referer, y no se guarda ni se
 * loguea en ningún paso (next.config.ts saca esta ruta del log de `next dev`).
 */
export async function GET(request: NextRequest): Promise<NextResponse> {
  const e = entorno();
  const segura = cookieSegura(request.nextUrl, e.nodeEnv);
  const cookieState = nombreCookie(COOKIE_STATE, e.nodeEnv);
  const parametros = request.nextUrl.searchParams;
  const token = parametros.get("auth") ?? "";
  const stateDevuelto = parametros.get("state") ?? "";
  const flujo = leerFlujo(request.cookies.get(cookieState)?.value);
  // Sin cookie nadie entra: ahí el de la URL solo elige en qué pantalla se muestra el error.
  const quien = flujo?.quien ?? quienIngresa(stateDevuelto) ?? (e.ciditucVecinos ? "vecino" : "personal");
  const personal = quien === "personal";
  const config = personal ? e.cidituc : e.ciditucVecinos;

  /** Redirige y, pase lo que pase, borra la cookie del state: es de un solo uso. */
  const redirigir = (ruta: string): NextResponse => {
    const respuesta = redirigirA(ruta);
    respuesta.cookies.set(cookieState, "", opcionesBorrado(segura, PATH_COOKIE_STATE));
    respuesta.headers.set("Cache-Control", "no-store");
    respuesta.headers.set("Referrer-Policy", "no-referrer");
    return respuesta;
  };
  const fallar = (error: ErrorIngreso): NextResponse =>
    redirigir(personal ? rutaDeLogin(flujo?.volver, error) : rutaIngresoVecino(destinoVecino(flujo?.volver), error));

  if (!config) return fallar("sin_configurar");

  /*
   * Las tres formas de fallar el state no se arreglan igual: sin cookie, pasaron
   * los diez minutos, el navegador no la mandó o el ingreso no empezó acá (un
   * callback anotado con un dominio viejo da esto en el primer intento); sin
   * `state` en la URL, el login no lo devolvió; distintos, dos ingresos se pisaron.
   */
  if (!stateDevuelto || !flujo || flujo.state !== stateDevuelto) {
    const causa: ErrorIngreso = !flujo ? "state_vencido" : !stateDevuelto ? "state_ausente" : "state_distinto";
    // Presencias, nunca valores: identifica el caso sin registrar el nonce ni el token.
    log.warn("ingreso.state_rechazado", {
      quien,
      causa,
      cookiePresente: Boolean(flujo),
      statePresente: Boolean(stateDevuelto),
      tokenPresente: Boolean(token),
    });
    return fallar(causa);
  }
  if (!token) return fallar("sin_token");

  const validacion = await validarTokenCidituc(token, {
    apiUrl: config.apiUrl,
    ruta: personal ? RUTA_AUTH_STATUS : RUTA_AUTH_STATUS_VECINOS,
  });
  if (!validacion.ok) return fallar(validacion.error);
  // Cidituc manda los nombres en mayúsculas.
  const persona: PersonaCidituc = {
    ...validacion.persona,
    nombre: nombreDePersona(validacion.persona.nombre),
    apellido: nombreDePersona(validacion.persona.apellido),
  };

  try {
    return personal ? await ingresarPersonal(persona) : await ingresarVecino(persona);
  } catch (error) {
    // La base caída o una carrera rara. Cidituc ya validó a la persona, así que
    // el mensaje no puede ser "Cidituc no está disponible".
    log.error("ingreso.error_interno", { quien, ...resumenError(error) });
    return fallar("error_interno");
  }

  async function ingresarVecino({ ciditucId, cuil, nombre, apellido }: PersonaCidituc): Promise<NextResponse> {
    const sesion = await firmarVecino({ ciditucId, cuil, nombre: nombre.slice(0, 80), apellido: apellido.slice(0, 80) }, e.secretoSesion);
    log.info("ingreso_vecino.ok");
    const respuesta = redirigir(destinoVecino(flujo?.volver));
    respuesta.cookies.set(nombreCookie(COOKIE_VECINO, e.nodeEnv), sesion, opcionesCookie(segura, VIDA_VECINO_SEG));
    return respuesta;
  }

  async function ingresarPersonal(p: PersonaCidituc): Promise<NextResponse> {
    const cookieSesion = nombreCookie(COOKIE_SESION, e.nodeEnv);
    const resultado = await ingresarConCidituc(dependenciasIngreso, p, ipDeSolicitud(request.headers));

    if (!resultado.ok) {
      log.info("ingreso.rechazado", { motivo: resultado.motivo, usuarioId: resultado.usuarioId });
      if (resultado.motivo === "cidituc_distinto") return fallar("cidituc_distinto");
      // Sin alta o inactivo: /sin-acceso le muestra su nombre y CUIL según
      // Cidituc para que pida el alta. Van firmados en una cookie, no en la URL.
      const respuesta = redirigir("/sin-acceso");
      respuesta.cookies.set(
        COOKIE_SIN_ACCESO,
        await firmarSinAcceso({ cuil: p.cuil, nombre: p.nombre, apellido: p.apellido, motivo: resultado.motivo }, e.secretoSesion),
        opcionesCookie(segura, VIDA_SIN_ACCESO_SEG, "/sin-acceso"),
      );
      respuesta.cookies.set(cookieSesion, "", opcionesBorrado(segura));
      return respuesta;
    }

    const { usuario } = resultado;
    const ahora = segundosAhora();
    const sesion = await emitirSesion(
      { usuarioId: usuario.id, sesionVersion: usuario.sesionVersion, inicio: ahora, via: "cidituc" },
      e.secretoSesion,
      ahora,
    );
    if (!sesion) throw new Error("No se pudo emitir una sesión recién iniciada");

    log.info("ingreso.ok", { usuarioId: usuario.id, primerIngreso: resultado.primerIngreso });
    const respuesta = redirigir(destinoSeguro(flujo?.volver) ?? inicioPara(usuario));
    respuesta.cookies.set(cookieSesion, sesion.token, opcionesCookie(segura, sesion.maxAge));
    respuesta.cookies.set(COOKIE_SIN_ACCESO, "", opcionesBorrado(segura, "/sin-acceso"));
    return respuesta;
  }
}
