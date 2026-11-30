import { esFechaValida, type FechaISO } from "@/lib/fechas";
import type { ErrorCampo } from "../expedientes/errores";
import { normalizarNomenclatura, normalizarPadron } from "../publico/concesiones";
import { numeroDeSeccion, aRomano, SECCION_MAXIMA_JARDIN, VENCIMIENTO_MINIMO } from "../publico/renovacion";

/**
 * La validación del registro de concesiones (30/11/2026; migración
 * *_concesiones): una fila escrita a mano en /admin/concesiones o leída de un
 * CSV. Pura, para probarla. Los largos y las formas son los de los CHECKs de
 * la base.
 *
 * Por ahora el registro es del Cementerio Jardín y de sepulturas (lo único que
 * calcula el simulador): la sección va en romanos, de I a XL.
 */

export const LARGOS_CONCESION = { padron: 20, nomenclatura: 60, lote: 20, numero: 20 } as const;

/** Lo que se guarda de una concesión (sin cementerio ni monumento: los pone el dominio). */
export interface DatosConcesion {
  padron: string;
  padronNorm: string;
  nomenclatura: string | null;
  nomenclaturaNorm: string | null;
  seccion: string;
  lote: string;
  numero: string | null;
  ultimoVencimiento: FechaISO;
}

export type FilaLeida = { ok: true; datos: DatosConcesion } | { ok: false; errores: ErrorCampo[] };

function texto(v: unknown): string {
  if (typeof v === "string") return v.replace(/\s+/g, " ").trim();
  if (typeof v === "number" && Number.isFinite(v)) return String(v);
  return "";
}

/** "17/11/2026", "17-11-2026" o "2026-11-17" → "2026-11-17"; si no, null. */
export function leerFecha(valor: string): FechaISO | null {
  const v = valor.trim();
  if (esFechaValida(v)) return v;
  const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(v);
  if (!m) return null;
  const iso = `${m[3]}-${m[2]!.padStart(2, "0")}-${m[1]!.padStart(2, "0")}`;
  return esFechaValida(iso) ? iso : null;
}

/** Un lote o número: sin espacios de más, en mayúsculas y, si es solo dígitos, sin ceros a la izquierda. */
function leerLoteONumero(v: string): string {
  const s = v.toUpperCase();
  return /^\d+$/.test(s) ? s.replace(/^0+(?=\d)/, "") : s;
}

function sinControl(v: string): boolean {
  return !/[\u0000-\u001f\u007f]/.test(v);
}

/**
 * Valida una concesión: padrón, nomenclatura (opcional), sección, lote, número
 * (opcional) y último vencimiento. Devuelve los datos normalizados o cada error
 * en su campo.
 */
export function leerFilaConcesion(entrada: Readonly<Record<string, unknown>>): FilaLeida {
  const errores: ErrorCampo[] = [];

  const padron = texto(entrada.padron);
  const padronNorm = padron ? normalizarPadron(padron) : null;
  if (!padron) errores.push({ ruta: "padron", mensaje: "Escribí el número de padrón" });
  else if (padron.length > LARGOS_CONCESION.padron || padronNorm === null) errores.push({ ruta: "padron", mensaje: "El padrón son solo números (hasta 10 cifras)" });

  const nomenclaturaTexto = texto(entrada.nomenclatura);
  const nomenclaturaNorm = nomenclaturaTexto ? normalizarNomenclatura(nomenclaturaTexto) : null;
  if (nomenclaturaTexto && (nomenclaturaTexto.length > LARGOS_CONCESION.nomenclatura || nomenclaturaNorm === null)) {
    errores.push({ ruta: "nomenclatura", mensaje: "La nomenclatura son números separados por guiones, por ejemplo 3-01-02-25-1" });
  }

  const seccionTexto = texto(entrada.seccion);
  const seccionNumero = seccionTexto ? numeroDeSeccion(seccionTexto) : null;
  if (!seccionTexto) errores.push({ ruta: "seccion", mensaje: "Elegí la sección" });
  else if (seccionNumero === null) errores.push({ ruta: "seccion", mensaje: `La sección va en números romanos, de I a ${aRomano(SECCION_MAXIMA_JARDIN)}` });

  const lote = leerLoteONumero(texto(entrada.lote));
  if (!lote) errores.push({ ruta: "lote", mensaje: "Escribí el lote" });
  else if (lote.length > LARGOS_CONCESION.lote || !sinControl(lote)) errores.push({ ruta: "lote", mensaje: `El lote tiene hasta ${LARGOS_CONCESION.lote} caracteres` });

  const numero = leerLoteONumero(texto(entrada.numero));
  if (numero && (numero.length > LARGOS_CONCESION.numero || !sinControl(numero))) {
    errores.push({ ruta: "numero", mensaje: `El número tiene hasta ${LARGOS_CONCESION.numero} caracteres` });
  }

  const fechaTexto = texto(entrada.ultimoVencimiento);
  const ultimoVencimiento = fechaTexto ? leerFecha(fechaTexto) : null;
  if (!fechaTexto) errores.push({ ruta: "ultimoVencimiento", mensaje: "Escribí la fecha del último vencimiento" });
  else if (ultimoVencimiento === null) errores.push({ ruta: "ultimoVencimiento", mensaje: "La fecha va como 17/11/2026 o 2026-11-17" });
  else if (ultimoVencimiento < VENCIMIENTO_MINIMO || ultimoVencimiento > "2100-12-31") {
    errores.push({ ruta: "ultimoVencimiento", mensaje: "La fecha tiene que ser de 1950 en adelante" });
  }

  if (errores.length > 0) return { ok: false, errores };
  return {
    ok: true,
    datos: {
      padron,
      padronNorm: padronNorm!,
      nomenclatura: nomenclaturaTexto || null,
      nomenclaturaNorm,
      seccion: aRomano(seccionNumero!),
      lote,
      numero: numero || null,
      ultimoVencimiento: ultimoVencimiento!,
    },
  };
}

// ---------------------------------------------------------------------------
// CSV
// ---------------------------------------------------------------------------

export const MAXIMO_FILAS_CSV = 5000;

/** Los encabezados que se aceptan para cada campo (sin acentos ni mayúsculas). */
const COLUMNAS: Readonly<Record<keyof Omit<DatosConcesion, "padronNorm" | "nomenclaturaNorm">, readonly string[]>> = {
  padron: ["padron", "padron municipal", "n padron"],
  nomenclatura: ["nomenclatura", "nomenclatura catastral"],
  seccion: ["seccion"],
  lote: ["lote"],
  numero: ["numero", "nro", "n"],
  ultimoVencimiento: ["ultimo vencimiento", "vencimiento", "ultimo_vencimiento", "fecha de vencimiento"],
};

export const ENCABEZADO_CSV = "padron;nomenclatura;seccion;lote;numero;ultimo_vencimiento";

function claveDeEncabezado(valor: string): string {
  return valor
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[°º.]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/** Parte una línea por el separador, respetando comillas ("a;b" y "" adentro). */
export function partirLinea(linea: string, separador: string): string[] {
  const salida: string[] = [];
  let actual = "";
  let entreComillas = false;
  for (let i = 0; i < linea.length; i++) {
    const c = linea[i]!;
    if (entreComillas) {
      if (c === '"' && linea[i + 1] === '"') {
        actual += '"';
        i++;
      } else if (c === '"') entreComillas = false;
      else actual += c;
    } else if (c === '"' && actual.trim() === "") {
      entreComillas = true;
      actual = "";
    } else if (c === separador) {
      salida.push(actual);
      actual = "";
    } else actual += c;
  }
  salida.push(actual);
  return salida;
}

export interface ErrorCsv {
  /** La línea del archivo (la 1 es el encabezado). */
  linea: number;
  mensaje: string;
}

export type CsvLeido = { ok: true; filas: Array<{ linea: number; datos: DatosConcesion }> } | { ok: false; errores: ErrorCsv[] };

/**
 * Lee un CSV de concesiones: un encabezado con los nombres de las columnas
 * (padrón, nomenclatura, sección, lote, número y último vencimiento, en
 * cualquier orden; nomenclatura y número pueden faltar) y una fila por
 * concesión, separadas por punto y coma, coma o tabulación. Si hay un error en
 * cualquier fila, no devuelve ninguna: se corrige el archivo y se vuelve a
 * subir. Un padrón o una nomenclatura repetidos dentro del archivo es error.
 */
export function leerCsvConcesiones(contenido: string): CsvLeido {
  const lineas = contenido.replace(/^﻿/, "").split(/\r\n|\n|\r/);
  const primera = lineas.findIndex((l) => l.trim() !== "");
  if (primera === -1) return { ok: false, errores: [{ linea: 1, mensaje: "El archivo está vacío" }] };

  const encabezado = lineas[primera]!;
  const separador = [";", "\t", ","].map((s) => [s, encabezado.split(s).length] as const).sort((a, b) => b[1] - a[1])[0]![0];
  const nombres = partirLinea(encabezado, separador).map(claveDeEncabezado);
  const indices = new Map<keyof typeof COLUMNAS, number>();
  for (const [campo, alias] of Object.entries(COLUMNAS) as Array<[keyof typeof COLUMNAS, readonly string[]]>) {
    const i = nombres.findIndex((n) => alias.includes(n));
    if (i !== -1) indices.set(campo, i);
  }
  const faltan = (["padron", "seccion", "lote", "ultimoVencimiento"] as const).filter((c) => !indices.has(c));
  if (faltan.length > 0) {
    const nombresFaltan = faltan.map((c) => (c === "ultimoVencimiento" ? "ultimo_vencimiento" : c)).join(", ");
    return { ok: false, errores: [{ linea: primera + 1, mensaje: `Faltan columnas en el encabezado: ${nombresFaltan}. Tiene que ser como: ${ENCABEZADO_CSV}` }] };
  }

  const errores: ErrorCsv[] = [];
  const filas: Array<{ linea: number; datos: DatosConcesion }> = [];
  const padrones = new Map<string, number>();
  const nomenclaturas = new Map<string, number>();
  for (let i = primera + 1; i < lineas.length; i++) {
    const linea = lineas[i]!;
    if (linea.trim() === "") continue;
    if (filas.length + errores.length >= MAXIMO_FILAS_CSV) {
      errores.push({ linea: i + 1, mensaje: `El archivo tiene más de ${MAXIMO_FILAS_CSV} filas: partilo en varios` });
      break;
    }
    const valores = partirLinea(linea, separador);
    const entrada: Record<string, string> = {};
    for (const [campo, indice] of indices) entrada[campo] = valores[indice] ?? "";
    const r = leerFilaConcesion(entrada);
    if (!r.ok) {
      errores.push({ linea: i + 1, mensaje: r.errores.map((e) => e.mensaje).join(". ") });
      continue;
    }
    const otraPadron = padrones.get(r.datos.padronNorm);
    if (otraPadron !== undefined) {
      errores.push({ linea: i + 1, mensaje: `El padrón ${r.datos.padron} ya está en la línea ${otraPadron}` });
      continue;
    }
    const otraNomenclatura = r.datos.nomenclaturaNorm ? nomenclaturas.get(r.datos.nomenclaturaNorm) : undefined;
    if (otraNomenclatura !== undefined) {
      errores.push({ linea: i + 1, mensaje: `La nomenclatura ${r.datos.nomenclatura} ya está en la línea ${otraNomenclatura}` });
      continue;
    }
    padrones.set(r.datos.padronNorm, i + 1);
    if (r.datos.nomenclaturaNorm) nomenclaturas.set(r.datos.nomenclaturaNorm, i + 1);
    filas.push({ linea: i + 1, datos: r.datos });
  }
  if (errores.length > 0) return { ok: false, errores };
  if (filas.length === 0) return { ok: false, errores: [{ linea: primera + 2, mensaje: "El archivo no tiene filas debajo del encabezado" }] };
  return { ok: true, filas };
}
