import { ORDENANZA_TARIFARIA } from "@/lib/dominio/publico/renovacion";

/**
 * Los textos del simulador de la renovación (30/11/2026,
 * /tramites/simulador-renovacion) y el formato de los importes. Puro: lo usan
 * la página (servidor) y la búsqueda (navegador).
 */
export const SIMULADOR_RENOVACION = {
  ruta: "/tramites/simulador-renovacion",
  /**
   * Los requisitos de la renovación, del documento de la Dirección «Renovación
   * de Concesión» (16/12/2026). Van en el simulador y no salen de las
   * plantillas del expediente (la tarjeta de /tramites): esas son las que
   * controla el personal y cambiarlas es publicar versiones nuevas en la base.
   * `whatsapp`: el pedido que se hace por WhatsApp, con su mensaje.
   */
  requisitos: {
    personas: [
      { texto: "Fotocopia del DNI (frente y dorso)." },
      { texto: "Fotocopia de una boleta de servicio, para verificar el domicilio." },
      {
        texto: "Informe técnico.",
        whatsapp: { aviso: "Podés pedirlo por WhatsApp al", mensaje: "Hola. Quiero pedir el informe técnico de una sepultura para renovarla." },
      },
      {
        texto: "Tener pagos los últimos 5 años de conservación.",
        whatsapp: {
          aviso: "Podés pedir el estado de cuenta o la boleta por WhatsApp al",
          mensaje: "Hola. Quiero pedir el estado de cuenta de conservación de los últimos 5 años para renovar una sepultura.",
        },
      },
    ],
    juridicas: ["Personería jurídica de la asociación o sociedad.", "Acta de asamblea con la designación de autoridades vigentes."],
  },
  etiqueta: "Simulador",
  titulo: "Simulá la renovación de tu sepultura",
  bajada: "Calculá cuánto sale renovar una sepultura del Cementerio Jardín y hasta cuándo queda.",
  /** En /tramites (tarjeta de Renovación) y en /tramites/renovacion-online. */
  invitacion: "¿Querés saber cuánto te sale? Simulá la renovación antes de empezar.",
  avisoBeta: `Simulador en prueba. El importe es orientativo y sale de la ${ORDENANZA_TARIFARIA}: el que vale es el de la boleta.`,
  alcance: "Por ahora calcula solo sepulturas del Cementerio Jardín. Para otro cementerio o monumento, consultá en la Dirección de Cementerios.",
  ayudaVencimiento: "Está en el título de la concesión o en la última boleta de renovación. Si no lo sabés, consultalo por WhatsApp.",
  /**
   * 11/12/2026, observaciones de la Dirección: sin el ítem de los intereses (es
   * una consulta, no una liquidación) y los planes de pago con su texto.
   */
  noIncluye: [
    "Planes de pago: las opciones y condiciones de planes de pago serán informadas presencialmente en la Dirección de Cementerios, conforme a lo establecido junto con la DIM (Dirección de Ingresos Municipales).",
    "La conservación: tiene que estar paga aparte (últimos 5 años).",
  ],
  /** Entre los datos de la sepultura y el cálculo (11/12/2026). */
  verificarDatos: "Revisá que sean los datos de tu sepultura y tocá Calcular.",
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
