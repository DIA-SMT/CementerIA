import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { ArrowRight, MessageCircle } from "lucide-react";
import { PedirIngreso, VecinoIngresado } from "@/components/ingreso-vecino";
import { PaginaInterna } from "@/components/publico";
import {
  AvisoBeta,
  AvisoDatosDePrueba,
  ENLACE_SIMULADOR,
  FormularioManual,
  QueNoIncluye,
  RequisitosRenovacion,
  ResultadoSimulacion,
  TARJETA_SIMULADOR,
} from "@/components/simulador-renovacion";
import { vecinoActual } from "@/lib/auth/vecino";
import { CONCESIONES_PRUEBA } from "@/lib/dominio/publico/concesiones";
import { calcularRenovacion } from "@/lib/dominio/publico/renovacion";
import { entorno } from "@/lib/entorno";
import { hoyEnTucuman } from "@/lib/fechas";
import { enlaceWhatsapp } from "@/lib/presentacion/enlaces";
import { RENOVACION_ONLINE } from "@/lib/presentacion/sitio-publico";
import { leerParametrosSimulador, SIMULADOR_RENOVACION } from "@/lib/presentacion/simulador-renovacion";
import { BusquedaConcesion } from "./busqueda";

export const metadata: Metadata = { title: SIMULADOR_RENOVACION.titulo, description: SIMULADOR_RENOVACION.bajada };

/**
 * `/tramites/simulador-renovacion` (30/11/2026): el primer módulo de la
 * renovación online que acordamos con la Dirección (docs/fuentes, "Renovación online
 * (reunión de noviembre de 2026)"). Cuánto sale renovar una sepultura del
 * Jardín y hasta cuándo queda, en beta. Sin SIMULADOR_RENOVACION la página no
 * existe; con `prueba`, arriba va la búsqueda por padrón o nomenclatura (datos
 * ficticios hasta el enlace de la DIM). El cálculo a mano es un GET:
 * `?seccion=IV&vencimiento=2021-11-17`, y desde el 15/12/2026 está solo sin
 * búsqueda (`manual`): con la búsqueda, la Dirección no lo quiere.
 * Con CIDITUC_VECINOS=1 (23/12/2026), buscar pide ingresar con Ciudadano
 * Digital; los requisitos y el resto de la página se ven sin ingresar.
 */
export default async function PaginaSimuladorRenovacion(props: PageProps<"/tramites/simulador-renovacion">) {
  await connection();
  const e = entorno();
  const config = e.simuladorRenovacion;
  if (!config) notFound();

  const conBusqueda = config.busqueda !== null;
  const vecino = conBusqueda ? await vecinoActual() : null;
  const pedirIngreso = conBusqueda && e.ciditucVecinos !== null && !vecino;
  const manual = conBusqueda ? null : leerParametrosSimulador(await props.searchParams);
  const calculo = manual ? calcularRenovacion({ seccion: manual.seccion, ultimoVencimiento: manual.vencimiento, hoy: hoyEnTucuman() }) : null;
  const whatsapp = enlaceWhatsapp(RENOVACION_ONLINE.whatsapp, SIMULADOR_RENOVACION.mensajeWhatsapp);

  return (
    <PaginaInterna
      ruta="/tramites"
      subpagina={{ etiqueta: SIMULADOR_RENOVACION.etiqueta, titulo: SIMULADOR_RENOVACION.titulo, bajada: SIMULADOR_RENOVACION.bajada }}
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-6">
        <AvisoBeta />

        {vecino ? <VecinoIngresado nombre={`${vecino.nombre} ${vecino.apellido}`.trim()} /> : null}
        {pedirIngreso ? <PedirIngreso volver={SIMULADOR_RENOVACION.ruta} /> : null}
        {conBusqueda && !pedirIngreso ? (
          <section
            aria-label={"Buscar por padrón o nomenclatura"}
            className={`space-y-4 p-5 shadow-pub sm:p-6 ${TARJETA_SIMULADOR}`}
          >
            {config.busqueda === "prueba" ? <AvisoDatosDePrueba /> : null}
            {/* 03/12/2026: con Dircem, la nomenclatura es sección, cuadro y lote del Jardín (en campos separados desde el 11/12/2026). */}
            <BusquedaConcesion
              formato={config.busqueda === "dircem" ? "jardin" : "catastral"}
              ejemploPadron={config.busqueda === "prueba" ? CONCESIONES_PRUEBA[0]?.padron : undefined}
            />
          </section>
        ) : null}

        {/* 15/12/2026: con la búsqueda, la Dirección no quiere el cálculo a mano (el vencimiento sale de su base). */}
        {conBusqueda ? null : (
          <>
            <section aria-label="Calcular con la sección y el vencimiento" className={`p-5 shadow-pub sm:p-6 ${TARJETA_SIMULADOR}`}>
              <FormularioManual
                titulo="Escribí la sección y el último vencimiento"
                seccion={manual?.seccion ?? ""}
                vencimiento={manual?.vencimiento ?? ""}
                error={calculo && !calculo.ok ? calculo : null}
              />
            </section>
            {calculo?.ok ? <ResultadoSimulacion resultado={calculo.resultado} id="resultado-manual" /> : null}
          </>
        )}

        <RequisitosRenovacion telefono={RENOVACION_ONLINE.whatsapp} />

        <QueNoIncluye />

        <section aria-labelledby="titulo-seguir" className={`p-5 sm:p-6 ${TARJETA_SIMULADOR} bg-pub-seccion`}>
          <h2 id="titulo-seguir" className="flex items-center gap-2 text-[1.0625rem] font-bold text-pub-titulo">
            <MessageCircle className="h-5 w-5 shrink-0 text-pub-enlace" aria-hidden="true" />
            ¿Dudas o querés renovar?
          </h2>
          <p className="mt-2 text-[0.9375rem] text-pub-texto-secundario">
            Escribinos por WhatsApp al{" "}
            {whatsapp ? (
              <a href={whatsapp} target="_blank" rel="noopener noreferrer" className={ENLACE_SIMULADOR}>
                {RENOVACION_ONLINE.whatsapp}
              </a>
            ) : (
              <strong className="text-pub-titulo">{RENOVACION_ONLINE.whatsapp}</strong>
            )}{" "}
            (Dirección de Cementerios) o acercate a Mesa de Entradas.
          </p>
          {/* 16/12/2026: los requisitos van en la página (RequisitosRenovacion); con la renovación online, también su enlace. */}
          {e.renovacionOnline ? (
            <Link href={RENOVACION_ONLINE.ruta} className={`mt-3 inline-flex items-center gap-1 ${ENLACE_SIMULADOR}`}>
              Iniciar la renovación online
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          ) : null}
        </section>
      </div>
    </PaginaInterna>
  );
}
