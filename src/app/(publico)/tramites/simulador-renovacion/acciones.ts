"use server";

import { headers } from "next/headers";
import { envioDelMismoSitio, ipDeSolicitud } from "@/lib/auth/red";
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
 */

export type EstadoBusqueda =
  | { tipo: "inicial" }
  /**
   * `espera`: con el límite de Dircem, los segundos antes de volver a buscar
   * (la página muestra la cuenta regresiva y no reintenta sola) y una marca
   * distinta en cada respuesta, para que la cuenta arranque de nuevo.
   */
  | { tipo: "error"; por: BuscarPor; valor: string; mensaje: string; espera?: { segundos: number; marca: number } }
  | { tipo: "ok"; por: BuscarPor; valor: string; concesion: ConcesionPublica; calculo: CalculoRenovacion; prueba: boolean };

function fuente(): FuenteConcesiones | null {
  const e = entorno();
  const busqueda = e.simuladorRenovacion?.busqueda;
  if (busqueda === "dircem") return e.dircem ? fuenteDircem(llamarDia, e.dircem.claveVisitante) : null;
  return busqueda === "prueba" ? FUENTE_PRUEBA : busqueda === "base" ? FUENTE_BASE : null;
}

export async function accionBuscarConcesion(_anterior: EstadoBusqueda, datos: FormData): Promise<EstadoBusqueda> {
  const por: BuscarPor = datos.get("por") === "nomenclatura" ? "nomenclatura" : "padron";
  const crudo = datos.get("valor");
  const valor = typeof crudo === "string" ? crudo.slice(0, 40).trim() : "";
  const h = await headers();

  if (!envioDelMismoSitio(h)) {
    log.warn("simulador_renovacion.envio_ajeno", {});
    return { tipo: "error", por, valor, mensaje: "No pudimos validar el envío del formulario. Recargá la página y volvé a probar." };
  }
  const f = fuente();
  if (!f) return { tipo: "error", por, valor, mensaje: "La búsqueda no está disponible. Escribí la sección y el vencimiento más abajo." };
  const jardin = f.formatoUbicacion === "jardin";
  if (!valor) {
    return { tipo: "error", por, valor, mensaje: por === "padron" ? "Escribí el número de padrón." : jardin ? "Escribí la sección, el cuadro y el lote." : "Escribí la nomenclatura catastral." };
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
            ? "Escribí la sección, el cuadro y el lote separados por guiones, por ejemplo IV-2-25 (la sección va de I a XL)."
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
      const cual = por === "padron" ? "ese padrón" : jardin ? "esa ubicación" : "esa nomenclatura";
      return {
        tipo: "error",
        por,
        valor,
        mensaje: `No encontramos una sepultura con ${cual}. Revisalo o escribí la sección y el vencimiento más abajo.`,
      };
    }
    const concesion = r.concesion;
    const calculo = calcularRenovacion({ seccion: concesion.seccion, ultimoVencimiento: concesion.ultimoVencimiento, hoy: hoyEnTucuman() });
    return { tipo: "ok", por, valor, concesion, calculo, prueba: f.prueba };
  } catch (error) {
    log.error("simulador_renovacion.error_interno", resumenError(error));
    return { tipo: "error", por, valor, mensaje: "No pudimos hacer la búsqueda. Probá de nuevo en unos minutos." };
  }
}
