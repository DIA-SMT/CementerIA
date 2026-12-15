import {
  leerUbicacionJardin,
  normalizarPadron,
  type BuscarPor,
  type ConcesionPublica,
  type FuenteConcesiones,
  type ResultadoBusquedaConcesion,
} from "@/lib/dominio/publico/concesiones";
import { aRomano, numeroDeSeccion, SECCION_MAXIMA_JARDIN, sumarAnios } from "@/lib/dominio/publico/renovacion";
import { esFechaValida, formatearFecha, type FechaISO } from "@/lib/fechas";
import {
  etiquetaCementerio,
  etiquetaMonumento,
  ID_JARDIN,
  ID_SEPULTURA,
  interpretarSobre,
  limpiarBusqueda,
  limpiarFicha,
  llamadaBusqueda,
  llamadaFicha,
  type Busqueda,
  type Interpretacion,
  type LlamarDia,
  type Monumento,
  type Renglon,
} from "./contrato";
import { pVisitante } from "./visitante";

/**
 * La fuente `dircem` del simulador de la renovación (03/12/2026;
 * SIMULADOR_RENOVACION=dircem, docs/dircem.md): el padrón o la ubicación
 * (sección, cuadro y lote) se buscan en la base oficial de Dircem, y de la
 * ficha salen la sección y el último vencimiento. Reemplaza a la fuente
 * `base` (el registro que cargaba la Dirección a mano) cuando Dircem está
 * configurado.
 *
 * Dos consultas por búsqueda: la búsqueda y la ficha del único resultado que
 * sirve (una sepultura del Jardín, el alcance del simulador). Cuentan para el
 * límite por visitante de Dircem (30 búsquedas y 60 fichas cada 5 minutos);
 * si se pasa, el simulador muestra la espera y no reintenta solo.
 *
 * Sin `server-only`: recibe quién llama a la base (`llamar`), así se prueba
 * con un doble. La usa la Server Action con llamarDia() (conexion.ts).
 */

const CEMENTERIO_JARDIN = "JARDIN";
const MONUMENTO_SEPULTURA = "SEPULTURA/BOVEDA";

const MENSAJE_OCUPADO = "Servidor ocupado, intente más tarde.";

/** Una respuesta que no es ok, como resultado del simulador; 503 → tira (lo atrapa la acción). */
function noOk(i: Extract<Interpretacion, { ok: false }>): ResultadoBusquedaConcesion {
  if (i.status === 429) return { ok: false, motivo: "limite", mensaje: MENSAJE_OCUPADO, reintento: i.reintento ?? 60 };
  if (i.status === 404) return { ok: false, motivo: "no_encontrada" };
  if (i.status === 400) return { ok: false, motivo: "aviso", mensaje: "Revisá los datos de la búsqueda." };
  throw new Error(`dircem: ${i.codigo}`);
}

const esSepulturaDelJardin = (r: { cementerio: string; tipo_monumento: string }) =>
  r.cementerio === CEMENTERIO_JARDIN && r.tipo_monumento === MONUMENTO_SEPULTURA;

/** El valor de un campo de la ubicación por su rótulo ("Sección"), o "". */
function campo(ficha: Monumento, etiqueta: string): string {
  return ficha.ubicacion.find((u) => u.etiqueta.toLowerCase() === etiqueta.toLowerCase())?.valor.trim() ?? "";
}

/** "4" o "IV" → "IV"; fuera del Jardín o ilegible, null. */
export function seccionEnRomanos(valor: string): string | null {
  const n = /^\d+$/.test(valor) ? Number(valor) : numeroDeSeccion(valor);
  return n !== null && n >= 1 && n <= SECCION_MAXIMA_JARDIN ? aRomano(n) : null;
}

/**
 * El último vencimiento de la ficha: el mayor entre los vencimientos del
 * historial y el del contrato vigente (fecha del contrato más sus años). Sin
 * ninguno, null.
 */
export function ultimoVencimiento(ficha: Monumento): FechaISO | null {
  const candidatos: FechaISO[] = ficha.historial.map((m) => m.fecha_vencimiento).filter((f): f is FechaISO => f !== null && esFechaValida(f));
  const anios = ficha.anios_contrato;
  if (ficha.fecha_contrato && esFechaValida(ficha.fecha_contrato) && anios !== null && Number.isInteger(anios) && anios >= 1 && anios <= 99) {
    candidatos.push(sumarAnios(ficha.fecha_contrato, anios));
  }
  return candidatos.length === 0 ? null : candidatos.reduce((a, b) => (b > a ? b : a));
}

/** "Nº 123 · 05/04/2016", lo que haya de los dos; nada, "". */
function numeroYFecha(numero: number | null, fecha: FechaISO | null): string {
  return [numero === null ? "" : `Nº ${numero}`, fecha && esFechaValida(fecha) ? formatearFecha(fecha) : ""].filter(Boolean).join(" · ");
}

/**
 * Título, contrato, expediente, libro y folio de la ficha (11/12/2026): lo que
 * el titular tiene en sus papeles para reconocer la sepultura. Los mismos que
 * muestra /consulta/sepulturas; sin dato, no van.
 */
export function datosCatastrales(ficha: Monumento): { etiqueta: string; valor: string }[] {
  const contrato = [
    ficha.fecha_contrato && esFechaValida(ficha.fecha_contrato) ? `Desde el ${formatearFecha(ficha.fecha_contrato)}` : "",
    ficha.anios_contrato === null ? "" : `por ${ficha.anios_contrato} años`,
  ]
    .filter(Boolean)
    .join(", ");
  const libroYFolio = [ficha.libro === null ? "" : `Libro ${ficha.libro}`, ficha.folio === null ? "" : `Folio ${ficha.folio}`].filter(Boolean).join(" · ");
  return [
    { etiqueta: "Título", valor: numeroYFecha(ficha.titulo, ficha.fecha_titulo) },
    { etiqueta: "Contrato vigente", valor: contrato },
    { etiqueta: "Expediente", valor: numeroYFecha(ficha.expediente, ficha.fecha_expediente) },
    { etiqueta: "Libro y folio", valor: libroYFolio },
  ].filter((d) => d.valor !== "");
}

/** La ficha de Dircem como la concesión que muestra el simulador, sin datos de personas. */
export function concesionDeFicha(ficha: Monumento): ConcesionPublica | { error: string } {
  const seccion = seccionEnRomanos(campo(ficha, "Sección"));
  if (!seccion) return { error: "No pudimos leer la sección de esa sepultura. Consultá el importe por WhatsApp con la Dirección de Cementerios." };
  const vencimiento = ultimoVencimiento(ficha);
  if (!vencimiento) {
    return { error: "La Dirección no tiene registrado el vencimiento de esa sepultura. Consultalo por WhatsApp con la Dirección de Cementerios." };
  }
  const cuadro = campo(ficha, "Cuadro");
  return {
    padron: ficha.padron === null ? "" : String(ficha.padron),
    nomenclatura: "",
    cementerio: etiquetaCementerio(ficha.cementerio),
    seccion,
    lote: campo(ficha, "Lote"),
    numero: "",
    monumento: etiquetaMonumento(ficha.tipo_monumento),
    ultimoVencimiento: vencimiento,
    ubicacion: [`Sección ${seccion}`, cuadro ? `Cuadro ${cuadro}` : "", `Lote ${campo(ficha, "Lote") || "—"}`].filter(Boolean).join(" · "),
    catastrales: datosCatastrales(ficha),
    datosAl: ficha.datos_al,
  };
}

/** La búsqueda del simulador como búsqueda de Dircem; null si el valor no se lee. */
export function busquedaDircem(por: BuscarPor, valor: string): Busqueda | null {
  if (por === "padron") {
    const p = normalizarPadron(valor);
    return p && Number(p) >= 1 && Number(p) <= 99_999_999 ? { tipo: "padron", padron: Number(p) } : null;
  }
  const u = leerUbicacionJardin(valor);
  // En el Jardín, la base recibe sección, cuadro y lote como cuadro, zona y lote (rotulos()).
  return u ? { tipo: "nomenclatura", cementerio_id: ID_JARDIN, tipo_monumento_id: ID_SEPULTURA, cuadro: u.seccion, zona: u.cuadro, lote: u.lote } : null;
}

function describir(r: Renglon): string {
  return [r.tipo_monumento ? etiquetaMonumento(r.tipo_monumento) : "", r.cementerio ? etiquetaCementerio(r.cementerio) : ""].filter(Boolean).join(", ") || "otro monumento";
}

export function fuenteDircem(llamar: LlamarDia, claveVisitante: string): FuenteConcesiones {
  return {
    prueba: false,
    formatoUbicacion: "jardin",
    async buscar(por, valor, ip) {
      const busqueda = busquedaDircem(por, valor);
      if (!busqueda) return { ok: false, motivo: "no_encontrada" };
      const visitante = pVisitante(ip, claveVisitante);

      const b = interpretarSobre(await llamar(llamadaBusqueda(busqueda, visitante)));
      if (!b.ok) return noOk(b);
      const { resultados } = limpiarBusqueda(b.sobre);
      if (resultados.length === 0) return { ok: false, motivo: "no_encontrada" };
      const delJardin = resultados.filter(esSepulturaDelJardin);
      if (delJardin.length === 0) {
        return {
          ok: false,
          motivo: "aviso",
          mensaje: `${por === "padron" ? "Ese padrón" : "Esa ubicación"} no es de una sepultura del Cementerio Jardín Norte (es: ${describir(resultados[0]!)}). Por ahora el simulador calcula solo esas: para otro monumento, consultá en la Dirección de Cementerios.`,
        };
      }
      if (delJardin.length > 1) {
        return {
          ok: false,
          motivo: "aviso",
          mensaje: "Ese padrón tiene más de una sepultura en el Jardín. Buscala por ubicación: sección, cuadro y lote.",
        };
      }

      const f = interpretarSobre(await llamar(llamadaFicha(visitante, delJardin[0]!.ref)));
      if (!f.ok) return noOk(f);
      const concesion = concesionDeFicha(limpiarFicha(f.sobre));
      return "error" in concesion ? { ok: false, motivo: "aviso", mensaje: concesion.error } : { ok: true, concesion };
    },
  };
}
