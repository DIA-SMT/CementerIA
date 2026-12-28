"use server";

import { headers } from "next/headers";
import { envioDelMismoSitio, ipDeSolicitud } from "@/lib/auth/red";
import { vecinoActual } from "@/lib/auth/vecino";
import { llamarDia } from "@/lib/dircem/conexion";
import { fuenteDircem } from "@/lib/dircem/simulador";
import { FUENTE_BASE } from "@/lib/dominio/concesiones/servidor";
import { FUENTE_PRUEBA, normalizarBusqueda, type BuscarPor, type ConcesionPublica, type FuenteConcesiones } from "@/lib/dominio/publico/concesiones";
import { calcularRenovacion, type CalculoRenovacion } from "@/lib/dominio/publico/renovacion";
import { entorno } from "@/lib/entorno";
import { hoyEnTucuman } from "@/lib/fechas";
import { log, resumenError } from "@/lib/log";

/**
 * La búsqueda del simulador de la renovación (30/11/2026): padrón o
 * nomenclatura por POST (no van en la URL) y, si aparece, la concesión sin
 * datos personales y el cálculo. La fuente es la de prueba
 * (SIMULADOR_RENOVACION=prueba), el registro de concesiones de nuestra base
 * (`base`, 30/11/2026, con su límite de búsquedas por IP:
 * src/lib/dominio/concesiones/) o, desde el 03/12/2026, la base oficial de
 * Dircem (`dircem`, src/lib/dircem/simulador.ts: padrón o sección-cuadro-lote,
 * con el límite por visitante de Dircem).
 *
 * 11/12/2026 (observaciones de la Dirección): con Dircem, la nomenclatura
 * llega en tres campos (sección, cuadro y lote; el Jardín y la sepultura son
 * fijos) y el cálculo se muestra recién cuando el titular revisó los datos y
 * tocó Calcular. Con JavaScript eso pasa en el navegador; sin JavaScript, el
 * botón vuelve a enviar la búsqueda con `calcular`.
 *
 * 23/12/2026: con el ingreso de vecinos prendido (CIDITUC_VECINOS=1), buscar
 * pide haber ingresado con Ciudadano Digital. La página ya no muestra el
 * formulario; esto lo controla en el servidor.
 */

export type EstadoBusqueda =
  | { tipo: "inicial" }
  /**
   * `espera`: con el límite de Dircem, los segundos antes de volver a buscar
   * (la página muestra la cuenta regresiva y no reintenta sola) y una marca
   * distinta en cada respuesta, para que la cuenta arranque de nuevo.
   */
  | { tipo: "error"; por: BuscarPor; valor: string; mensaje: string; espera?: { segundos: number; marca: number } }
  | { tipo: "ok"; por: BuscarPor; valor: string; concesion: ConcesionPublica; calculo: CalculoRenovacion; prueba: boolean; calcular: boolean };

/** Un campo de texto del formulario, recortado; si no viene, "". */
function texto(datos: FormData, nombre: string, max: number): string {
  const v = datos.get(nombre);
  return typeof v === "string" ? v.slice(0, max).trim() : "";
}

/**
 * Lo que se busca: el campo `valor` o, con la nomenclatura del Jardín en tres
 * campos, "IV-2-25". Si falta alguno de los tres, "" (el mensaje de vacío).
 */
function valorDeBusqueda(por: BuscarPor, datos: FormData): string {
  if (por === "nomenclatura" && datos.has("seccion")) {
    const partes = [texto(datos, "seccion", 6), texto(datos, "cuadro", 6), texto(datos, "lote", 8)];
    return partes.every(Boolean) ? partes.join("-") : "";
  }
  return texto(datos, "valor", 40);
}

function fuente(): FuenteConcesiones | null {
  const e = entorno();
  const busqueda = e.simuladorRenovacion?.busqueda;
  if (busqueda === "dircem") return e.dircem ? fuenteDircem(llamarDia, e.dircem.claveVisitante) : null;
  return busqueda === "prueba" ? FUENTE_PRUEBA : busqueda === "base" ? FUENTE_BASE : null;
}

export async function accionBuscarConcesion(_anterior: EstadoBusqueda, datos: FormData): Promise<EstadoBusqueda> {
  const por: BuscarPor = datos.get("por") === "nomenclatura" ? "nomenclatura" : "padron";
  const valor = valorDeBusqueda(por, datos);
  const calcular = datos.get("calcular") === "1";
  const h = await headers();

  if (!envioDelMismoSitio(h)) {
    log.warn("simulador_renovacion.envio_ajeno", {});
    return { tipo: "error", por, valor, mensaje: "No pudimos validar el envío del formulario. Recargá la página y volvé a probar." };
  }
  if (entorno().ciditucVecinos && !(await vecinoActual())) {
    return { tipo: "error", por, valor, mensaje: "Tu ingreso con Ciudadano Digital venció. Recargá la página y volvé a ingresar para buscar." };
  }
  const f = fuente();
  if (!f) return { tipo: "error", por, valor, mensaje: "La búsqueda no está disponible por ahora. Consultá el importe por WhatsApp con la Dirección de Cementerios." };
  const jardin = f.formatoUbicacion === "jardin";
  if (!valor) {
    return { tipo: "error", por, valor, mensaje: por === "padron" ? "Escribí el número de padrón." : jardin ? "Completá la sección, el cuadro y el lote." : "Escribí la nomenclatura catastral." };
  }
  if (normalizarBusqueda(por, valor, f.formatoUbicacion) === null) {
    return {
      tipo: "error",
      por,
      valor,
      mensaje:
        por === "padron"
          ? "El padrón son solo números."
          : jardin
            ? "Revisá la sección, el cuadro y el lote: el cuadro es un número de 0 a 99 y el lote, de 0 a 9999."
            : "La nomenclatura son números separados por guiones, por ejemplo 3-01-02-25-1.",
    };
  }

  try {
    const r = await f.buscar(por, valor, ipDeSolicitud(h));
    if (!r.ok && r.motivo === "limite") {
      return { tipo: "error", por, valor, mensaje: r.mensaje, ...(r.reintento ? { espera: { segundos: r.reintento, marca: Date.now() } } : {}) };
    }
    if (!r.ok && r.motivo === "aviso") return { tipo: "error", por, valor, mensaje: r.mensaje };
    if (!r.ok) {
      const cual = por === "padron" ? "ese padrón" : "esa nomenclatura";
      return {
        tipo: "error",
        por,
        valor,
        mensaje: `No encontramos una sepultura con ${cual}. Revisá los datos o consultá por WhatsApp con la Dirección de Cementerios.`,
      };
    }
    const concesion = r.concesion;
    const calculo = calcularRenovacion({ seccion: concesion.seccion, ultimoVencimiento: concesion.ultimoVencimiento, hoy: hoyEnTucuman() });
    return { tipo: "ok", por, valor, concesion, calculo, prueba: f.prueba, calcular };
  } catch (error) {
    log.error("simulador_renovacion.error_interno", resumenError(error));
    return { tipo: "error", por, valor, mensaje: "No pudimos hacer la búsqueda. Probá de nuevo en unos minutos." };
  }
}
