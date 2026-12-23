import "server-only";
import { cache } from "react";
import { connection } from "next/server";
import { publico, type DatosLanding } from "@/lib/dominio/publico/servidor";
import type { CementerioPublico, ContenidoSitioPublico, FichaPatrimonioPublica } from "@/lib/dominio/sitio";
import { sitio } from "@/lib/dominio/sitio/servidor";
import { log, resumenError } from "@/lib/log";
import { slugCementerio } from "@/lib/presentacion/sitio-publico";

/**
 * Lo que leen las páginas públicas (28/10/2026), cada una lo suyo. Si la base
 * no responde, la página sale igual sin esos datos: cada sección dice lo que
 * dice cuando no hay nada (docs/api-dominio.md, 25.4), y el log lo anota con
 * la página (`publico.sitio_sin_datos`, `publico.tramites_sin_datos`).
 *
 * `connection()`: la base, en cada pedido; nada que prerenderizar ni guardar
 * en un caché compartido.
 */

/** Sin datos del sitio (la base no respondió). */
const SITIO_VACIO: ContenidoSitioPublico = { cementerios: [], hayHorarios: false, recorridos: [], fechas: [], novedades: [], contacto: null, preguntas: [] };

export async function contenidoDelSitio(pagina: string): Promise<ContenidoSitioPublico> {
  await connection();
  return sitio.contenidoPublico().catch((error: unknown) => {
    log.error("publico.sitio_sin_datos", { pagina, ...resumenError(error) });
    return SITIO_VACIO;
  });
}

export type DatosDeCementerio =
  | { estado: "ok"; cementerio: CementerioPublico; fichas: FichaPatrimonioPublica[] }
  /** No está en el catálogo, o la Dirección no lo muestra. */
  | { estado: "no_existe" }
  /** La base no respondió: no es un 404. */
  | { estado: "sin_datos" };

/**
 * Un cementerio visible con sus fichas de patrimonio (23/12/2026), por su
 * nombre en la dirección ("oeste"). Con `cache`: los metadatos y la página lo
 * piden una sola vez.
 */
export const paginaDeCementerio = cache(async (slug: string): Promise<DatosDeCementerio> => {
  await connection();
  try {
    const cementerio = (await sitio.contenidoPublico()).cementerios.find((c) => slugCementerio(c.codigo) === slug);
    if (!cementerio) return { estado: "no_existe" };
    return { estado: "ok", cementerio, fichas: await sitio.patrimonioPublico(cementerio.id) };
  } catch (error) {
    log.error("publico.sitio_sin_datos", { pagina: "/cementerios/[cementerio]", ...resumenError(error) });
    return { estado: "sin_datos" };
  }
});

/** Los trámites de las plantillas publicadas; `null` si la base no respondió ("No pudimos cargar esta información ahora"). */
export async function tramitesPublicados(): Promise<DatosLanding | null> {
  await connection();
  return publico.datosLanding().catch((error: unknown) => {
    log.error("publico.tramites_sin_datos", resumenError(error));
    return null;
  });
}
