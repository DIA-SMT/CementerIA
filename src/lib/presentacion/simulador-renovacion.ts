import { ORDENANZA_TARIFARIA } from "@/lib/dominio/publico/renovacion";

/**
 * Los textos del simulador de la renovación (30/11/2026,
 * /tramites/simulador-renovacion) y el formato de los importes. Puro: lo usan
 * la página (servidor) y la búsqueda (navegador).
 */
export const SIMULADOR_RENOVACION = {
  ruta: "/tramites/simulador-renovacion",
  etiqueta: "Simulador",
  titulo: "Simulá la renovación de tu sepultura",
  bajada: "Calculá cuánto sale renovar una sepultura del Cementerio Jardín y hasta cuándo queda.",
  /** En /tramites (tarjeta de Renovación) y en /tramites/renovacion-online. */
  invitacion: "¿Querés saber cuánto te sale? Simulá la renovación antes de empezar.",
  avisoBeta: `Simulador en prueba. El importe es orientativo y sale de la ${ORDENANZA_TARIFARIA}: el que vale es el de la boleta.`,
  alcance: "Por ahora calcula solo sepulturas del Cementerio Jardín. Para otro cementerio o monumento, consultá en la Dirección de Cementerios.",
  ayudaVencimiento: "Está en el título de la concesión o en la última boleta de renovación. Si no lo sabés, consultalo por WhatsApp.",
  noIncluye: [
    "Intereses por pago fuera de término: si corresponden, los suma la boleta.",
    "Planes de pago: con más de un período atrasado, podés consultar la forma de pago al iniciar el trámite.",
    "La conservación: tiene que estar paga aparte (últimos 5 años).",
  ],
  aValidar: "Importe a confirmar por la Dirección",
  datosDePrueba: "Datos de prueba: probá con el padrón 900101, 900102 o 900103. No son concesiones reales.",
  mensajeWhatsapp: "Hola. Quiero consultar el último vencimiento de una sepultura del Cementerio Jardín para renovarla.",
} as const;

const PESOS = new Intl.NumberFormat("es-AR", { style: "currency", currency: "ARS", minimumFractionDigits: 2 });

/** 33303 → "$ 33.303,00". */
export function formatearPesos(importe: number): string {
  // Intl pone un espacio duro entre el signo y el número: se deja uno común.
  return PESOS.format(importe).replace(/ /g, " ");
}

/** "1 período", "3 períodos". */
export function textoPeriodos(n: number): string {
  return n === 1 ? "1 período" : `${n} períodos`;
}

/** Lo que llega en la URL del cálculo a mano (`?seccion=IV&vencimiento=2021-11-17`): texto corto o vacío. */
export function leerParametrosSimulador(params: Record<string, string | string[] | undefined>): { seccion: string; vencimiento: string } | null {
  const uno = (v: string | string[] | undefined) => (typeof v === "string" ? v.slice(0, 20).trim() : "");
  const seccion = uno(params.seccion);
  const vencimiento = uno(params.vencimiento);
  return seccion || vencimiento ? { seccion, vencimiento } : null;
}
