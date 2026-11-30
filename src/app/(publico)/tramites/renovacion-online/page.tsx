import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { PaginaInterna } from "@/components/publico";
import { RenovacionOnline } from "@/components/renovacion-online";
import { entorno } from "@/lib/entorno";
import { enlaceWhatsapp } from "@/lib/presentacion/enlaces";
import { RENOVACION_ONLINE } from "@/lib/presentacion/sitio-publico";
import { SIMULADOR_RENOVACION } from "@/lib/presentacion/simulador-renovacion";

export const metadata: Metadata = { title: RENOVACION_ONLINE.titulo, description: RENOVACION_ONLINE.bajada };

/**
 * `/tramites/renovacion-online` (26/11/2026): la pantalla previa de la
 * renovación de sepultura online, con los requisitos que pidió la Dirección.
 * El formulario está fuera de CementerIA (RENOVACION_ONLINE_URL): sin esa
 * variable, la página no existe y /tramites no la ofrece.
 */
export default async function PaginaRenovacionOnline() {
  // La configuración se lee al pedir la página, no en el build.
  await connection();
  const config = entorno().renovacionOnline;
  if (!config) notFound();

  return (
    <PaginaInterna
      ruta="/tramites"
      subpagina={{ etiqueta: RENOVACION_ONLINE.etiqueta, titulo: RENOVACION_ONLINE.titulo, bajada: RENOVACION_ONLINE.bajada }}
    >
      <RenovacionOnline
        formularioUrl={config.formularioUrl}
        dimUrl={config.dimUrl}
        whatsappUrl={enlaceWhatsapp(RENOVACION_ONLINE.whatsapp, RENOVACION_ONLINE.mensajeWhatsapp)}
        simuladorUrl={entorno().simuladorRenovacion ? SIMULADOR_RENOVACION.ruta : null}
      />
    </PaginaInterna>
  );
}
