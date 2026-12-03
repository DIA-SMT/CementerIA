import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ShieldCheck } from "lucide-react";
import { PaginaInterna } from "@/components/publico";
import { entorno } from "@/lib/entorno";
import { CONSULTA_SEPULTURAS } from "@/lib/presentacion/sitio-publico";
import { ConsultaSepulturas } from "./consulta-sepulturas";

export const metadata: Metadata = {
  title: CONSULTA_SEPULTURAS.titulo,
  description: CONSULTA_SEPULTURAS.bajada,
  referrer: "no-referrer",
};

/**
 * /consulta/sepulturas (03/12/2026; docs/dircem.md): la consulta de
 * sepulturas, nichos y mausoleos con los datos oficiales de la Dirección de
 * Cementerios (Dircem), por padrón, ubicación o expediente. Sin nombres ni
 * datos de personas: el contrato de Dircem no los trae.
 *
 * Sin la configuración de Dircem (DIRCEM_SUP_URL), la página no existe. Sin
 * sesión (el proxy no corre bajo /consulta); `Cache-Control: no-store` y
 * `Referrer-Policy: no-referrer` salen de next.config.ts, como en /consulta.
 */
export default async function PaginaConsultaSepulturas() {
  await connection();
  if (!entorno().dircem) notFound();
  return (
    <PaginaInterna
      ruta="/consulta"
      subpagina={{ etiqueta: CONSULTA_SEPULTURAS.etiqueta, titulo: CONSULTA_SEPULTURAS.titulo, bajada: CONSULTA_SEPULTURAS.bajada }}
    >
      <ConsultaSepulturas />
      <p className="mx-auto mt-6 flex max-w-3xl gap-2 text-[0.8125rem] leading-relaxed text-pub-texto-secundario">
        <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-pub-enlace" aria-hidden="true" />
        <span>{CONSULTA_SEPULTURAS.privacidad}</span>
      </p>
    </PaginaInterna>
  );
}
