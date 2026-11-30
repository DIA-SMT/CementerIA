import type { FechaISO } from "@/lib/fechas";

/**
 * La búsqueda de una concesión para el simulador de la renovación
 * (30/11/2026): el vecino escribe el padrón municipal o la nomenclatura
 * catastral y ve la ubicación y el último vencimiento, sin ningún dato
 * personal. Hay dos fuentes: la de prueba (`FUENTE_PRUEBA`, datos ficticios)
 * y, desde el 30/11/2026, el registro de concesiones de nuestra base
 * (src/lib/dominio/concesiones/, que carga la Dirección), hasta que esté el
 * enlace de consulta de la DIM.
 *
 * Lo que cumple toda fuente (también la de la DIM, cuando llegue):
 *
 * - Devolver solo `ConcesionPublica`: nada de titular, DNI, domicilio ni
 *   correo. Esos datos se muestran recién con CIDITuc nivel 2 y si el DNI de
 *   la cuenta es el del titular (la etapa 2, que no está).
 * - Un límite de búsquedas por IP (la de la base: auditoria.busquedas_concesion):
 *   si no, se recorre el padrón entero.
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
}

export type ResultadoBusquedaConcesion =
  | { ok: true; concesion: ConcesionPublica }
  | { ok: false; motivo: "no_encontrada" }
  | { ok: false; motivo: "limite"; mensaje: string };

export interface FuenteConcesiones {
  /** Datos ficticios: la página lo avisa. */
  readonly prueba: boolean;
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

export function normalizarBusqueda(por: BuscarPor, valor: string): string | null {
  return por === "padron" ? normalizarPadron(valor) : normalizarNomenclatura(valor);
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
