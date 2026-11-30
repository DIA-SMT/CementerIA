"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowLeft, ArrowRight, MessageCircle } from "lucide-react";
import { RENOVACION_ONLINE } from "@/lib/presentacion/sitio-publico";

/**
 * La pantalla previa de la renovación de sepultura online (26/11/2026,
 * /tramites/renovacion-online): los tres requisitos para tildar, cómo pedir
 * el comprobante de conservación, la declaración y el botón que lleva al
 * formulario, que está fuera de CementerIA. El botón se habilita cuando están
 * tildados los requisitos y la declaración: es un recordatorio para el
 * vecino, no un control (el formulario valida lo suyo).
 *
 * Es la única parte con JavaScript de la página. Sin él, las casillas no
 * habilitan el botón: el <noscript> deja el enlace al formulario.
 */

/** El de FOCO_PUBLICO (src/components/publico.tsx), sin traer ese módulo al cliente. */
const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-foco";

const BOTON_BASE =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border px-4 py-2 text-[0.9375rem] font-semibold transition-colors duration-150";
const BOTON_PRIMARIO = `${BOTON_BASE} ${FOCO} border-primario bg-primario text-white hover:border-primario-oscuro hover:bg-primario-oscuro`;
const BOTON_DESHABILITADO = `${BOTON_BASE} cursor-not-allowed border-pub-borde-control bg-pub-chip text-pub-texto-secundario`;
const BOTON_SECUNDARIO = `${BOTON_BASE} ${FOCO} border-pub-borde-control bg-pub-superficie text-pub-titulo hover:border-pub-enlace hover:bg-pub-chip`;
const TARJETA = "rounded-pub-tarjeta border border-pub-borde bg-pub-superficie";
const ENLACE = `rounded-sm font-semibold text-pub-enlace underline underline-offset-2 ${FOCO}`;
const CASILLA = `mt-0.5 h-5 w-5 shrink-0 accent-[var(--color-primario)] ${FOCO}`;

export function RenovacionOnline({
  formularioUrl,
  dimUrl,
  whatsappUrl,
  simuladorUrl = null,
}: {
  formularioUrl: string;
  dimUrl: string | null;
  /** El wa.me con el mensaje ya escrito, o null si el número no sirviera. */
  whatsappUrl: string | null;
  /** El simulador de la renovación (30/11/2026), si está habilitado. */
  simuladorUrl?: string | null;
}) {
  const [tildados, setTildados] = useState<ReadonlySet<number>>(new Set());
  const [declara, setDeclara] = useState(false);
  const listo = tildados.size === RENOVACION_ONLINE.requisitos.length && declara;

  function alternar(i: number, valor: boolean) {
    setTildados((antes) => {
      const nuevo = new Set(antes);
      if (valor) nuevo.add(i);
      else nuevo.delete(i);
      return nuevo;
    });
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <section aria-labelledby="titulo-requisitos" className={`p-5 shadow-pub sm:p-6 ${TARJETA}`}>
        <h2 id="titulo-requisitos" className="text-[1.1875rem] font-bold text-pub-titulo">
          Requisitos y documentación
        </h2>
        <p className="mt-1 text-[0.9375rem] text-pub-texto-secundario">Antes de comenzar, asegurate de cumplir con estos requisitos:</p>
        <ul className="mt-4 flex flex-col gap-3">
          {RENOVACION_ONLINE.requisitos.map((r, i) => (
            <li key={r.titulo}>
              <label className="flex cursor-pointer items-start gap-3 rounded-xl border border-pub-borde p-3.5 hover:border-pub-enlace">
                <input type="checkbox" className={CASILLA} checked={tildados.has(i)} onChange={(e) => alternar(i, e.target.checked)} />
                <span>
                  <span className="block font-bold text-pub-titulo">
                    {i + 1}. {r.titulo}
                  </span>
                  <span className="mt-0.5 block text-[0.90625rem] text-pub-texto-secundario">{r.detalle}</span>
                </span>
              </label>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="titulo-comprobante" className={`p-5 sm:p-6 ${TARJETA} bg-pub-seccion`}>
        <h2 id="titulo-comprobante" className="flex items-center gap-2 text-[1.0625rem] font-bold text-pub-titulo">
          <MessageCircle className="h-5 w-5 shrink-0 text-pub-enlace" aria-hidden="true" />
          ¿Todavía no tenés el comprobante del punto 3?
        </h2>
        <p className="mt-2 text-[0.9375rem] text-pub-texto-secundario">
          Podés pedir el estado de cuenta de los últimos 5 años de conservación por WhatsApp al{" "}
          {whatsappUrl ? (
            <a href={whatsappUrl} target="_blank" rel="noopener noreferrer" className={ENLACE}>
              {RENOVACION_ONLINE.whatsapp}
            </a>
          ) : (
            <strong className="text-pub-titulo">{RENOVACION_ONLINE.whatsapp}</strong>
          )}{" "}
          (atención y solicitudes)
          {dimUrl ? (
            <>
              {" "}o en la{" "}
              <a href={dimUrl} target="_blank" rel="noopener noreferrer" className={ENLACE}>
                página de la DIM
              </a>
            </>
          ) : (
            " o en la página de la DIM"
          )}
          .
        </p>
        <p className="mt-2 text-[0.9375rem] text-pub-texto-secundario">Tené estos archivos listos en tu dispositivo antes de pasar al formulario de carga.</p>
        {simuladorUrl ? (
          <p className="mt-2 text-[0.9375rem] text-pub-texto-secundario">
            ¿Querés saber cuánto te sale?{" "}
            <Link href={simuladorUrl} className={ENLACE}>
              Simulá la renovación
            </Link>
            .
          </p>
        ) : null}
      </section>

      <section aria-label="Declaración" className={`p-5 sm:p-6 ${TARJETA}`}>
        <label className="flex cursor-pointer items-start gap-3">
          <input type="checkbox" className={CASILLA} checked={declara} onChange={(e) => setDeclara(e.target.checked)} />
          <span className="font-semibold text-pub-titulo">{RENOVACION_ONLINE.declaracion}</span>
        </label>
        <div className="mt-5 flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
          <Link href="/tramites" className={BOTON_SECUNDARIO}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Volver
          </Link>
          {listo ? (
            <a href={formularioUrl} rel="noopener" className={BOTON_PRIMARIO}>
              Iniciar trámite online
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </a>
          ) : (
            <button type="button" disabled aria-describedby="falta-tildar" className={BOTON_DESHABILITADO}>
              Iniciar trámite online
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
        <noscript>
          <p className="mt-3 text-[0.875rem] text-pub-texto-secundario">
            Si cumplís con los requisitos,{" "}
            <a href={formularioUrl} rel="noopener" className={ENLACE}>
              iniciá el trámite online
            </a>
            .
          </p>
        </noscript>
        <p id="falta-tildar" aria-live="polite" className="mt-3 text-[0.875rem] text-pub-texto-secundario">
          {listo ? "Todo listo: el formulario se abre en el sitio del trámite online." : "Tildá los tres requisitos y la declaración para continuar."}
        </p>
      </section>
    </div>
  );
}
