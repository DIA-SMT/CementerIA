"use server";

import { headers } from "next/headers";
import { envioDelMismoSitio, ipDeSolicitud } from "@/lib/auth/red";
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
 * (SIMULADOR_RENOVACION=prueba) o, desde el 30/11/2026, el registro de
 * concesiones de nuestra base (`base`, con su límite de búsquedas por IP:
 * src/lib/dominio/concesiones/).
 */

export type EstadoBusqueda =
  | { tipo: "inicial" }
  | { tipo: "error"; por: BuscarPor; valor: string; mensaje: string }
  | { tipo: "ok"; por: BuscarPor; valor: string; concesion: ConcesionPublica; calculo: CalculoRenovacion; prueba: boolean };

function fuente(): FuenteConcesiones | null {
  const busqueda = entorno().simuladorRenovacion?.busqueda;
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
  if (!valor) return { tipo: "error", por, valor, mensaje: por === "padron" ? "Escribí el número de padrón." : "Escribí la nomenclatura catastral." };
  if (normalizarBusqueda(por, valor) === null) {
    return {
      tipo: "error",
      por,
      valor,
      mensaje: por === "padron" ? "El padrón son solo números." : "La nomenclatura son números separados por guiones, por ejemplo 3-01-02-25-1.",
    };
  }

  try {
    const r = await f.buscar(por, valor, ipDeSolicitud(h));
    if (!r.ok && r.motivo === "limite") return { tipo: "error", por, valor, mensaje: r.mensaje };
    if (!r.ok) {
      return {
        tipo: "error",
        por,
        valor,
        mensaje: `No encontramos una sepultura con ${por === "padron" ? "ese padrón" : "esa nomenclatura"}. Revisalo o escribí la sección y el vencimiento más abajo.`,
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
