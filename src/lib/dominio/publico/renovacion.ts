import { esFechaValida, type FechaISO } from "@/lib/fechas";

/**
 * El simulador de la renovación de sepultura (30/11/2026; docs/fuentes,
 * "Renovación online (reunión de noviembre de 2026)"): cuánto sale renovar una
 * sepultura del Cementerio Jardín y hasta cuándo queda, según la Ordenanza
 * Tarifaria 5487/2025. Puro: sin base ni Next, para probarlo y para usarlo
 * también en el navegador.
 *
 * Lo que decidimos nosotros, a validar con la Dirección (docs/fuentes):
 *
 * - **Alcance:** solo sepulturas del Jardín (no llevan informe técnico ni
 *   inspección), con el titular vivo.
 * - **Períodos:** se renueva desde el último vencimiento, en tramos de 5
 *   años, hasta cubrir el día de hoy: con el contrato vigente o vencido hace
 *   menos de 5 años, un período; con más atraso, uno más por cada 5 años. Cada
 *   período al importe vigente de la ordenanza.
 * - **Derecho de oficina:** no se suma (`DERECHO_OFICINA` en null), como en
 *   la constancia que mandó la Dirección. Si la ordenanza lo sigue cobrando,
 *   se carga acá su importe.
 * - **Importes:** los confirmó la Dirección el 13/12/2026: A $ 31.303 (la
 *   constancia de ejemplo decía 33.303), B $ 26.013 y C $ 20.884.
 *   `aValidar` queda para cuando cambie la ordenanza y falte confirmar.
 * - Sin intereses por pago fuera de término ni planes de pago: es una
 *   consulta, no una liquidación. El simulador dice dónde se informan los planes.
 */

export const ORDENANZA_TARIFARIA = "Ordenanza Tarifaria N° 5487/2025";
export const ANIOS_POR_PERIODO = 5;

/** El Jardín numera las secciones en romanos, de I a XL (prisma/semilla/cementerios.ts). */
export const SECCION_MAXIMA_JARDIN = 40;

export interface SectorTarifario {
  codigo: "A" | "B" | "C";
  nombre: string;
  /** "Secciones I a IV", como en la ordenanza. */
  secciones: string;
  desde: number;
  /** null: "en adelante". */
  hasta: number | null;
  /** Arrendamiento o renovación de una sepultura por 5 años, en pesos. */
  importe: number;
  /** El importe sale de la foto torcida de la ordenanza: falta confirmarlo. */
  aValidar: boolean;
}

/** "Arrendamiento/Renovaciones x 5 años", Cementerio Jardín, sepulturas (tasa 175). */
export const SECTORES_JARDIN: readonly SectorTarifario[] = [
  { codigo: "A", nombre: "Sector A", secciones: "Secciones I a IV", desde: 1, hasta: 4, importe: 31_303, aValidar: false },
  { codigo: "B", nombre: "Sector B", secciones: "Secciones V a X", desde: 5, hasta: 10, importe: 26_013, aValidar: false },
  { codigo: "C", nombre: "Sector C", secciones: "Secciones XI en adelante", desde: 11, hasta: null, importe: 20_884, aValidar: false },
];

/** El derecho de oficina, si se suma a la renovación online. null: no se cobra. */
export const DERECHO_OFICINA: { importe: number } | null = null;

// ---------------------------------------------------------------------------
// Secciones en números romanos
// ---------------------------------------------------------------------------

const ROMANOS: readonly [number, string][] = [
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

/** 1 → "I", 14 → "XIV" (de 1 a 49, lo que alcanza para el Jardín). */
export function aRomano(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 49) throw new RangeError(`aRomano: ${n} fuera de 1 a 49`);
  let resto = n;
  let salida = "";
  if (resto >= 40) {
    salida = "XL";
    resto -= 40;
  }
  for (const [valor, letras] of ROMANOS) {
    while (resto >= valor) {
      salida += letras;
      resto -= valor;
    }
  }
  return salida;
}

/** Las secciones del Jardín, en orden: "I" a "XL". */
export const SECCIONES_JARDIN: readonly string[] = Array.from({ length: SECCION_MAXIMA_JARDIN }, (_, i) => aRomano(i + 1));

/** "iv", " IV " → 4. Solo la forma canónica ("IIII" no) y dentro del Jardín; si no, null. */
export function numeroDeSeccion(valor: string): number | null {
  const v = valor.trim().toUpperCase();
  const i = SECCIONES_JARDIN.indexOf(v);
  return i === -1 ? null : i + 1;
}

export function sectorDeSeccion(numero: number): SectorTarifario | null {
  return SECTORES_JARDIN.find((s) => numero >= s.desde && (s.hasta === null || numero <= s.hasta)) ?? null;
}

// ---------------------------------------------------------------------------
// El cálculo
// ---------------------------------------------------------------------------

/** La misma fecha `n` años después; el 29 de febrero cae el 28 si el año no es bisiesto. */
export function sumarAnios(fecha: FechaISO, n: number): FechaISO {
  if (!esFechaValida(fecha)) throw new RangeError(`sumarAnios: "${fecha}" no es una fecha`);
  const [a, m, d] = fecha.split("-").map(Number) as [number, number, number];
  const anio = a + n;
  const ultimoDelMes = new Date(Date.UTC(anio, m, 0)).getUTCDate();
  const dia = Math.min(d, ultimoDelMes);
  return `${String(anio).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

/** El vencimiento más viejo que se simula: antes, que lo vea la Dirección. */
export const VENCIMIENTO_MINIMO: FechaISO = "1950-01-01";

export interface PeriodoRenovacion {
  desde: FechaISO;
  hasta: FechaISO;
  /** Terminó antes de hoy: es un período atrasado. */
  vencido: boolean;
}

export interface ResultadoRenovacion {
  seccion: string;
  sector: SectorTarifario;
  ultimoVencimiento: FechaISO;
  /** El contrato está vencido hoy (el día del vencimiento todavía vale). */
  vencida: boolean;
  periodos: PeriodoRenovacion[];
  /** Hasta cuándo queda, pagando todos los períodos. */
  nuevoVencimiento: FechaISO;
  importePorPeriodo: number;
  subtotal: number;
  derechoOficina: number | null;
  total: number;
}

export type CalculoRenovacion = { ok: true; resultado: ResultadoRenovacion } | { ok: false; campo: "seccion" | "vencimiento"; mensaje: string };

/**
 * Cuánto sale renovar y hasta cuándo queda: los períodos de 5 años desde
 * `ultimoVencimiento` hasta pasar `hoy` (al menos uno), cada uno al importe del
 * sector de la sección, más el derecho de oficina si se cobra.
 */
export function calcularRenovacion(entrada: {
  seccion: string;
  ultimoVencimiento: string;
  hoy: FechaISO;
  derechoOficina?: { importe: number } | null;
}): CalculoRenovacion {
  const numero = numeroDeSeccion(entrada.seccion);
  if (numero === null) return { ok: false, campo: "seccion", mensaje: `Elegí la sección, de I a ${aRomano(SECCION_MAXIMA_JARDIN)}.` };
  const sector = sectorDeSeccion(numero);
  if (!sector) return { ok: false, campo: "seccion", mensaje: "Esa sección no tiene importe en la ordenanza." };

  const venc = entrada.ultimoVencimiento.trim();
  if (!esFechaValida(venc)) return { ok: false, campo: "vencimiento", mensaje: "Escribí la fecha del último vencimiento." };
  if (venc < VENCIMIENTO_MINIMO) {
    return { ok: false, campo: "vencimiento", mensaje: "Con un vencimiento tan viejo, consultá en la Dirección de Cementerios." };
  }
  const limite = sumarAnios(entrada.hoy, ANIOS_POR_PERIODO);
  if (venc > limite) {
    return { ok: false, campo: "vencimiento", mensaje: "Ese vencimiento es dentro de más de 5 años: todavía no hace falta renovar." };
  }

  const periodos: PeriodoRenovacion[] = [];
  let desde = venc;
  for (;;) {
    const hasta = sumarAnios(desde, ANIOS_POR_PERIODO);
    periodos.push({ desde, hasta, vencido: hasta < entrada.hoy });
    // Se sigue hasta que la vigencia nueva pase el día de hoy.
    if (hasta > entrada.hoy) break;
    desde = hasta;
  }

  const derecho = entrada.derechoOficina === undefined ? DERECHO_OFICINA : entrada.derechoOficina;
  const subtotal = sector.importe * periodos.length;
  const derechoOficina = derecho ? derecho.importe : null;
  return {
    ok: true,
    resultado: {
      seccion: aRomano(numero),
      sector,
      ultimoVencimiento: venc,
      vencida: venc < entrada.hoy,
      periodos,
      nuevoVencimiento: periodos[periodos.length - 1]!.hasta,
      importePorPeriodo: sector.importe,
      subtotal,
      derechoOficina,
      total: subtotal + (derechoOficina ?? 0),
    },
  };
}
