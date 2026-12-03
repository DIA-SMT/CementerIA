import type { FechaISO } from "@/lib/fechas";

/**
 * El contrato `dia_v1` de la base de Dircem (03/12/2026; docs/dircem.md): la
 * consulta de monumentos (sepulturas, nichos, mausoleos…) con los datos
 * oficiales de la Dirección de Cementerios. Puro: sin base ni Next, para
 * probarlo y para usar los tipos y los rótulos también en el navegador.
 *
 * Sale del kit de referencia que entregó Dircem (dia-consulta-kit 1.1.0,
 * lib/dircem/contrato.ts) con dos cambios:
 *
 * - **Lista de campos permitidos.** La respuesta de la base no se reenvía
 *   tal cual: `limpiarBusqueda`, `limpiarFicha` y `limpiarEstado` copian solo
 *   los campos del contrato, con su tipo. Si un día la base agrega un campo
 *   (el instructivo, §11, dice que puede), al navegador no llega hasta que lo
 *   sumemos acá. Es lo que pedimos el 15/11/2026: que un dato no autorizado no
 *   pueda viajar ni por error.
 * - **El sobre se interpreta** (`interpretarSobre`) y no solo se convierte en
 *   Response: el simulador de la renovación lo usa sin pasar por HTTP.
 */

// ---------------------------------------------------------------------------
// Catálogos y rótulos (instructivo §6.1)
// ---------------------------------------------------------------------------

export const CEMENTERIOS_DIRCEM = [
  { id: 1, nombre: "OESTE", etiqueta: "Cementerio del Oeste" },
  { id: 2, nombre: "NORTE", etiqueta: "Cementerio del Norte" },
  { id: 3, nombre: "JARDIN", etiqueta: "Cementerio Jardín Norte" },
] as const;

export const TIPOS_MONUMENTO_DIRCEM = [
  { id: 1, nombre: "SEPULTURA/BOVEDA", etiqueta: "Sepultura o bóveda" },
  { id: 2, nombre: "SOTANITO", etiqueta: "Sotanito" },
  { id: 3, nombre: "CAPILLA", etiqueta: "Capilla" },
  { id: 4, nombre: "MAUSOLEO", etiqueta: "Mausoleo" },
  { id: 5, nombre: "PANTEON", etiqueta: "Panteón" },
  { id: 6, nombre: "NICHO", etiqueta: "Nicho" },
] as const;

export const ID_JARDIN = 3;
export const ID_SEPULTURA = 1;
export const ID_NORTE = 2;
export const ID_NICHO = 6;

/** Los tamaños de nicho del Norte: van en el segundo campo de la ubicación. */
export const TAMANOS_NICHO = [
  { id: 1, etiqueta: "Grande" },
  { id: 2, etiqueta: "Chico" },
  { id: 3, etiqueta: "Urna" },
] as const;

/** "JARDIN" → "Cementerio Jardín Norte"; lo que no está en el catálogo, tal cual. */
export function etiquetaCementerio(nombre: string): string {
  return CEMENTERIOS_DIRCEM.find((c) => c.nombre === nombre)?.etiqueta ?? nombre;
}

/** "SEPULTURA/BOVEDA" → "Sepultura o bóveda"; lo que no está en el catálogo, tal cual. */
export function etiquetaMonumento(nombre: string): string {
  return TIPOS_MONUMENTO_DIRCEM.find((t) => t.nombre === nombre)?.etiqueta ?? nombre;
}

/**
 * Los rótulos de los tres campos de la ubicación, que la base recibe como
 * cuadro, zona y lote: Norte + Nicho → Galería / Tamaño / Nº de nicho; Jardín →
 * Sección / Cuadro / Lote; el resto → Cuadro / Zona / Lote.
 */
export function rotulos(cementerioId: number, tipoId: number): [string, string, string] {
  if (cementerioId === ID_NORTE && tipoId === ID_NICHO) return ["Galería", "Tamaño", "Nº de nicho"];
  if (cementerioId === ID_JARDIN) return ["Sección", "Cuadro", "Lote"];
  return ["Cuadro", "Zona", "Lote"];
}

// ---------------------------------------------------------------------------
// Las búsquedas: validación y llamada
// ---------------------------------------------------------------------------

export type Busqueda =
  | { tipo: "padron"; padron: number }
  | { tipo: "nomenclatura"; cementerio_id: number; tipo_monumento_id: number; cuadro: number; zona: number; lote: number }
  | { tipo: "expediente"; expediente: string };

export const PADRON_MAXIMO = 99_999_999;

const entero = (v: unknown, min: number, max: number): v is number => typeof v === "number" && Number.isInteger(v) && v >= min && v <= max;

/** `12345/24`: número de 1 a 8 dígitos, desde 1 (el 0 es «sin número»), y los dos últimos del año. */
export function expedienteValido(valor: string): boolean {
  const m = /^([0-9]{1,8})\/([0-9]{2})$/.exec(valor);
  return m !== null && Number(m[1]) >= 1;
}

/**
 * El cuerpo que manda el navegador, validado con las mismas reglas que vuelve
 * a aplicar la base (instructivo §6.1). Claves de más → inválido.
 */
export function validarBusqueda(cuerpo: unknown): Busqueda | null {
  if (typeof cuerpo !== "object" || cuerpo === null || Array.isArray(cuerpo)) return null;
  const c = cuerpo as Record<string, unknown>;
  const claves = Object.keys(c).sort().join(",");
  switch (c.tipo) {
    case "padron":
      return claves === "padron,tipo" && entero(c.padron, 1, PADRON_MAXIMO) ? { tipo: "padron", padron: c.padron } : null;
    case "nomenclatura":
      return claves === "cementerio_id,cuadro,lote,tipo,tipo_monumento_id,zona" &&
        entero(c.cementerio_id, 1, 3) &&
        entero(c.tipo_monumento_id, 1, 6) &&
        entero(c.cuadro, 0, 99) &&
        entero(c.zona, 0, 99) &&
        entero(c.lote, 0, 9999)
        ? { tipo: "nomenclatura", cementerio_id: c.cementerio_id, tipo_monumento_id: c.tipo_monumento_id, cuadro: c.cuadro, zona: c.zona, lote: c.lote }
        : null;
    case "expediente":
      return claves === "expediente,tipo" && typeof c.expediente === "string" && expedienteValido(c.expediente)
        ? { tipo: "expediente", expediente: c.expediente }
        : null;
  }
  return null;
}

export interface Llamada {
  sql: string;
  parametros: unknown[];
}

/** Siempre parametrizada y una sola sentencia por llamada (el pooler va en modo transacción). */
export function llamadaBusqueda(b: Busqueda, visitante: string): Llamada {
  switch (b.tipo) {
    case "padron":
      return { sql: "SELECT dia_v1.buscar_padron($1, $2) AS r", parametros: [visitante, b.padron] };
    case "nomenclatura":
      return {
        sql: "SELECT dia_v1.buscar_nomenclatura($1, $2, $3, $4, $5, $6) AS r",
        parametros: [visitante, b.cementerio_id, b.tipo_monumento_id, b.cuadro, b.zona, b.lote],
      };
    case "expediente":
      return { sql: "SELECT dia_v1.buscar_expediente($1, $2) AS r", parametros: [visitante, b.expediente] };
  }
}

export const llamadaFicha = (visitante: string, ref: string): Llamada => ({ sql: "SELECT dia_v1.ficha($1, $2) AS r", parametros: [visitante, ref] });
export const llamadaEstado = (): Llamada => ({ sql: "SELECT dia_v1.estado() AS r", parametros: [] });

/** La `ref` de la búsqueda: opaca, se pasa tal cual. Solo se acota el largo. */
export function refValida(ref: unknown): ref is string {
  return typeof ref === "string" && ref.length >= 16 && ref.length <= 200;
}

/** Quien llama a la base (src/lib/dircem/conexion.ts; en las pruebas, un doble). */
export type LlamarDia = (llamada: Llamada) => Promise<Record<string, unknown>>;

// ---------------------------------------------------------------------------
// Las respuestas, con solo los campos del contrato (instructivo §6.2 a §6.4)
// ---------------------------------------------------------------------------

export type Ubicacion = { etiqueta: string; valor: string }[];
export type Aviso = { codigo: string; texto: string };

export interface Renglon {
  ref: string;
  cementerio: string;
  tipo_monumento: string;
  ubicacion: Ubicacion;
}

export interface ResultadoBusqueda {
  resultados: Renglon[];
  truncado: boolean;
  datos_al: string | null;
}

export interface Movimiento {
  tipos_tramite: string[];
  fecha_contrato: FechaISO | null;
  anios: number | null;
  fecha_vencimiento: FechaISO | null;
  expediente: number | null;
  fecha_expediente: FechaISO | null;
  resolucion: string | null;
  fecha_resolucion: FechaISO | null;
  fecha_novedad: string | null;
  avisos: Aviso[];
}

export type CodigoEstadoTramite = "sin_tramite" | "en_tramite" | "concluido";

export interface Monumento {
  cementerio: string;
  tipo_monumento: string;
  ubicacion: Ubicacion;
  padron: number | null;
  expediente: number | null;
  fecha_expediente: FechaISO | null;
  titulo: number | null;
  fecha_titulo: FechaISO | null;
  libro: number | null;
  folio: number | null;
  fecha_contrato: FechaISO | null;
  anios_contrato: number | null;
  estado_tramite: { codigo: CodigoEstadoTramite; texto: string } | null;
  avisos: Aviso[];
  historial: Movimiento[];
  datos_al: string | null;
}

export interface Estado {
  estado: "ok" | "degradado";
  datos_al: string | null;
  contrato: string;
}

type Objeto = Record<string, unknown>;

const esObjeto = (v: unknown): v is Objeto => typeof v === "object" && v !== null && !Array.isArray(v);
const texto = (v: unknown, max = 200): string => (typeof v === "string" ? v.slice(0, max) : "");
const textoONulo = (v: unknown, max = 200): string | null => (typeof v === "string" ? v.slice(0, max) : null);
const numeroONulo = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const fechaONula = (v: unknown): FechaISO | null => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
/** Un instante ISO 8601 ("2026-11-30T21:00:00Z"); lo que no se pueda leer, null. */
const instanteONulo = (v: unknown): string | null => (typeof v === "string" && v.length <= 40 && !Number.isNaN(Date.parse(v)) ? v : null);
const lista = <T>(v: unknown, f: (x: unknown) => T | null, max = 200): T[] =>
  Array.isArray(v) ? v.slice(0, max).map(f).filter((x): x is T => x !== null) : [];

function limpiarUbicacion(v: unknown): Ubicacion {
  return lista(v, (u) => (esObjeto(u) ? { etiqueta: texto(u.etiqueta, 40), valor: texto(u.valor, 60) } : null), 6);
}

function limpiarAvisos(v: unknown): Aviso[] {
  return lista(v, (a) => (esObjeto(a) ? { codigo: texto(a.codigo, 60), texto: texto(a.texto, 300) } : null), 20);
}

function limpiarRenglon(v: unknown): Renglon | null {
  if (!esObjeto(v) || !refValida(v.ref)) return null;
  return { ref: v.ref, cementerio: texto(v.cementerio, 40), tipo_monumento: texto(v.tipo_monumento, 40), ubicacion: limpiarUbicacion(v.ubicacion) };
}

export function limpiarBusqueda(sobre: Objeto): ResultadoBusqueda {
  return {
    resultados: lista(sobre.resultados, limpiarRenglon, 50),
    truncado: sobre.truncado === true,
    datos_al: instanteONulo(sobre.datos_al),
  };
}

function limpiarMovimiento(v: unknown): Movimiento | null {
  if (!esObjeto(v)) return null;
  return {
    tipos_tramite: lista(v.tipos_tramite, (t) => (typeof t === "string" ? t.slice(0, 60) : null), 5),
    fecha_contrato: fechaONula(v.fecha_contrato),
    anios: numeroONulo(v.anios),
    fecha_vencimiento: fechaONula(v.fecha_vencimiento),
    expediente: numeroONulo(v.expediente),
    fecha_expediente: fechaONula(v.fecha_expediente),
    resolucion: textoONulo(v.resolucion, 60),
    fecha_resolucion: fechaONula(v.fecha_resolucion),
    fecha_novedad: instanteONulo(v.fecha_novedad),
    avisos: limpiarAvisos(v.avisos),
  };
}

const CODIGOS_ESTADO: readonly CodigoEstadoTramite[] = ["sin_tramite", "en_tramite", "concluido"];

export function limpiarFicha(sobre: Objeto): Monumento {
  const e = sobre.estado_tramite;
  const estado =
    esObjeto(e) && typeof e.codigo === "string" && (CODIGOS_ESTADO as readonly string[]).includes(e.codigo)
      ? { codigo: e.codigo as CodigoEstadoTramite, texto: texto(e.texto, 60) }
      : null;
  return {
    cementerio: texto(sobre.cementerio, 40),
    tipo_monumento: texto(sobre.tipo_monumento, 40),
    ubicacion: limpiarUbicacion(sobre.ubicacion),
    padron: numeroONulo(sobre.padron),
    expediente: numeroONulo(sobre.expediente),
    fecha_expediente: fechaONula(sobre.fecha_expediente),
    titulo: numeroONulo(sobre.titulo),
    fecha_titulo: fechaONula(sobre.fecha_titulo),
    libro: numeroONulo(sobre.libro),
    folio: numeroONulo(sobre.folio),
    fecha_contrato: fechaONula(sobre.fecha_contrato),
    anios_contrato: numeroONulo(sobre.anios_contrato),
    estado_tramite: estado,
    avisos: limpiarAvisos(sobre.avisos),
    historial: lista(sobre.historial, limpiarMovimiento, 200),
    datos_al: instanteONulo(sobre.datos_al),
  };
}

export function limpiarEstado(sobre: Objeto): Estado {
  return {
    estado: sobre.estado === "ok" ? "ok" : "degradado",
    datos_al: instanteONulo(sobre.datos_al),
    contrato: texto(sobre.contrato, 20),
  };
}

// ---------------------------------------------------------------------------
// El sobre de la base y su respuesta HTTP (instructivo §7)
// ---------------------------------------------------------------------------

export type Interpretacion =
  | { ok: true; sobre: Objeto }
  /** `reintento`: segundos, solo con 429. */
  | { ok: false; status: number; codigo: string; reintento: number | null };

/**
 * Las funciones de dia_v1 devuelven siempre `{ status, codigo, … }`. Se decide
 * por `status` y `codigo`, nunca por el texto (el `detail` no se reenvía: los
 * mensajes del sitio son nuestros).
 */
export function interpretarSobre(sobre: unknown): Interpretacion {
  if (!esObjeto(sobre)) return { ok: false, status: 503, codigo: "respuesta_invalida", reintento: null };
  const status = typeof sobre.status === "number" ? sobre.status : 200;
  const codigo = typeof sobre.codigo === "string" ? sobre.codigo : "ok";
  if (codigo === "ok" && status === 200) return { ok: true, sobre };
  const reintento = status === 429 && typeof sobre.reintento === "number" && sobre.reintento > 0 ? Math.ceil(sobre.reintento) : status === 429 ? 60 : null;
  return { ok: false, status: [400, 404, 429].includes(status) ? status : 503, codigo: codigo.slice(0, 40), reintento };
}

export interface Problema {
  type: "about:blank";
  title: string;
  status: number;
  codigo: string;
  detail: string;
}

const PROBLEMAS: Record<number, { title: string; detail: string }> = {
  400: { title: "Entrada inválida", detail: "Revisá los datos de la búsqueda." },
  403: { title: "Origen no permitido", detail: "La consulta tiene que salir de una página de este sitio." },
  404: { title: "No encontrado", detail: "La consulta venció: buscá de nuevo." },
  429: { title: "Servidor ocupado", detail: "Servidor ocupado, intente más tarde." },
  503: { title: "Servicio no disponible", detail: "El servicio no está disponible en este momento." },
};

const SIN_CACHE = { "Cache-Control": "no-store" };

/** problem+json; con 429, `Retry-After`. */
export function problema(status: number, codigo: string, reintento?: number | null): Response {
  const p = PROBLEMAS[status] ?? PROBLEMAS[503]!;
  const cuerpo: Problema = { type: "about:blank", title: p.title, status, codigo, detail: p.detail };
  const encabezados: Record<string, string> = { "Content-Type": "application/problem+json", ...SIN_CACHE };
  if (reintento !== undefined && reintento !== null) encabezados["Retry-After"] = String(reintento);
  return new Response(JSON.stringify(cuerpo), { status, headers: encabezados });
}

/** El sobre convertido en la respuesta para el navegador, con solo los campos permitidos. */
export function respuestaDeSobre(sobre: unknown, limpiar: (s: Objeto) => object): Response {
  const i = interpretarSobre(sobre);
  if (!i.ok) return problema(i.status, i.codigo, i.reintento);
  return Response.json(limpiar(i.sobre), { status: 200, headers: SIN_CACHE });
}
