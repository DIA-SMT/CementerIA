import type { FechaISO } from "@/lib/fechas";
import { aRomano, numeroDeSeccion, SECCION_MAXIMA_JARDIN } from "./renovacion";

/**
 * La búsqueda de una concesión para el simulador de la renovación
 * (30/11/2026): el vecino escribe el padrón municipal o la nomenclatura
 * catastral y ve la ubicación y el último vencimiento, sin ningún dato
 * personal. Hay tres fuentes: la de prueba (`FUENTE_PRUEBA`, datos ficticios),
 * desde el 30/11/2026 el registro de concesiones de nuestra base
 * (src/lib/dominio/concesiones/, que carga la Dirección) y, desde el
 * 03/12/2026, la base oficial de Dircem (src/lib/dircem/simulador.ts).
 *
 * Lo que cumple toda fuente:
 *
 * - Devolver solo `ConcesionPublica`: nada de titular, DNI, domicilio ni
 *   correo. Esos datos se muestran recién con CIDITuc nivel 2 y si el DNI de
 *   la cuenta es el del titular (la etapa 2, que no está).
 * - Un límite de búsquedas por IP (la de la base: auditoria.busquedas_concesion;
 *   la de Dircem: por `p_visitante`, en su base): si no, se recorre el padrón
 *   entero.
 * - La búsqueda por DNI no va acá: con el DNI sin CIDITuc cualquiera sabría
 *   dónde está la sepultura de otro.
 */

export type BuscarPor = "padron" | "nomenclatura";

export interface ConcesionPublica {
  padron: string;
  nomenclatura: string;
  cementerio: string;
  /** En romanos, como la numera el Jardín. */
  seccion: string;
  lote: string;
  numero: string;
  monumento: string;
  ultimoVencimiento: FechaISO;
  /**
   * La ubicación ya armada ("Sección IV · Cuadro 2 · Lote 25"), si la fuente
   * la trae así (Dircem, 03/12/2026); si no, se arma con sección, lote y número.
   */
  ubicacion?: string;
  /**
   * Más datos catastrales para que el titular reconozca su sepultura antes de
   * calcular (11/12/2026, observaciones de la Dirección): título, contrato,
   * expediente, libro y folio, ya armados. Solo los que la fuente tiene.
   */
  catastrales?: { etiqueta: string; valor: string }[];
  /** Hasta cuándo están al día los datos de la fuente (Dircem: «Datos al»), un instante ISO. */
  datosAl?: string | null;
}

export type ResultadoBusquedaConcesion =
  | { ok: true; concesion: ConcesionPublica }
  | { ok: false; motivo: "no_encontrada" }
  /** `reintento`: segundos hasta poder volver a buscar, si la fuente lo sabe (Dircem). */
  | { ok: false; motivo: "limite"; mensaje: string; reintento?: number }
  /** La fuente encontró algo pero no sirve para el simulador (otro cementerio, varias…): su mensaje. */
  | { ok: false; motivo: "aviso"; mensaje: string };

/**
 * Cómo se escribe la búsqueda por ubicación: `catastral`, la nomenclatura
 * catastral en grupos de números ("3-01-02-25-1"); `jardin`, sección, cuadro y
 * lote del Jardín, como los numera Dircem ("IV-2-25").
 */
export type FormatoUbicacion = "catastral" | "jardin";

export interface FuenteConcesiones {
  /** Datos ficticios: la página lo avisa. */
  readonly prueba: boolean;
  /** Por defecto, `catastral`. */
  readonly formatoUbicacion?: FormatoUbicacion;
  /** `ip`: la de ipDeSolicitud() (src/lib/auth/red.ts), para el límite. */
  buscar(por: BuscarPor, valor: string, ip: string | null): Promise<ResultadoBusquedaConcesion>;
}

/** "000104512", "104.512" → "104512". Solo dígitos, de 1 a 10; si no, null. */
export function normalizarPadron(valor: string): string | null {
  const v = valor.trim().replace(/[.\s]/g, "");
  if (!/^\d{1,12}$/.test(v)) return null;
  const sinCeros = v.replace(/^0+(?=\d)/, "");
  return sinCeros.length <= 10 ? sinCeros : null;
}

/**
 * "3-01-02-25-1", "3.1.2.25.1", "3 01 02 25 1" → "3-1-2-25-1": grupos de
 * dígitos separados por guion, punto, barra o espacio, sin ceros a la
 * izquierda. De 2 a 8 grupos; si no, null.
 */
export function normalizarNomenclatura(valor: string): string | null {
  const v = valor.trim();
  if (!/^\d{1,6}(?:\s*[-./\s]\s*\d{1,6}){1,7}$/.test(v)) return null;
  return v
    .split(/\s*[-./\s]\s*/)
    .map((g) => g.replace(/^0+(?=\d)/, ""))
    .join("-");
}

/**
 * Sección, cuadro y lote del Jardín (03/12/2026, la búsqueda en Dircem):
 * "IV-2-25", "4 2 25", "iv/02/025" → { seccion: 4, cuadro: 2, lote: 25 }. La
 * sección en romanos o en números (de 1 a 40), el cuadro de 0 a 99 y el lote
 * de 0 a 9999, como los valida Dircem; si no, null.
 */
export function leerUbicacionJardin(valor: string): { seccion: number; cuadro: number; lote: number } | null {
  const m = /^([ivxlIVXL]{1,6}|\d{1,2})\s*[-./\s]\s*(\d{1,2})\s*[-./\s]\s*(\d{1,4})$/.exec(valor.trim());
  if (!m) return null;
  const seccion = /^\d+$/.test(m[1]!) ? Number(m[1]) : numeroDeSeccion(m[1]!);
  if (seccion === null || seccion < 1 || seccion > SECCION_MAXIMA_JARDIN) return null;
  return { seccion, cuadro: Number(m[2]), lote: Number(m[3]) };
}

export function normalizarBusqueda(por: BuscarPor, valor: string, formato: FormatoUbicacion = "catastral"): string | null {
  if (por === "padron") return normalizarPadron(valor);
  if (formato === "catastral") return normalizarNomenclatura(valor);
  const u = leerUbicacionJardin(valor);
  return u ? `${aRomano(u.seccion)}-${u.cuadro}-${u.lote}` : null;
}

// ---------------------------------------------------------------------------
// La fuente de prueba
// ---------------------------------------------------------------------------

/** Ficticios: un caso por situación (vigente, vencida, con períodos atrasados). */
export const CONCESIONES_PRUEBA: readonly ConcesionPublica[] = [
  {
    padron: "900101",
    nomenclatura: "3-01-02-25-1",
    cementerio: "Cementerio Jardín Norte",
    seccion: "I",
    lote: "25",
    numero: "1",
    monumento: "Sepultura",
    ultimoVencimiento: "2027-02-15",
  },
  {
    padron: "900102",
    nomenclatura: "3-07-04-12-3",
    cementerio: "Cementerio Jardín Norte",
    seccion: "VII",
    lote: "12",
    numero: "3",
    monumento: "Sepultura",
    ultimoVencimiento: "2024-05-10",
  },
  {
    padron: "900103",
    nomenclatura: "3-12-01-08-2",
    cementerio: "Cementerio Jardín Norte",
    seccion: "XII",
    lote: "8",
    numero: "2",
    monumento: "Sepultura",
    ultimoVencimiento: "2016-03-20",
  },
];

export function fuenteEnMemoria(concesiones: readonly ConcesionPublica[], prueba: boolean): FuenteConcesiones {
  return {
    prueba,
    async buscar(por, valor) {
      const buscado = normalizarBusqueda(por, valor);
      const c = buscado === null ? undefined : concesiones.find((x) => normalizarBusqueda(por, por === "padron" ? x.padron : x.nomenclatura) === buscado);
      return c ? { ok: true, concesion: c } : { ok: false, motivo: "no_encontrada" };
    },
  };
}

export const FUENTE_PRUEBA: FuenteConcesiones = fuenteEnMemoria(CONCESIONES_PRUEBA, true);
