"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, Search } from "lucide-react";
import { BOTON_SIMULADOR, CAMPO_SIMULADOR, DatosConcesion, ResultadoSimulacion } from "@/components/simulador-renovacion";
import type { BuscarPor } from "@/lib/dominio/publico/concesiones";
import { accionBuscarConcesion, type EstadoBusqueda } from "./acciones";

/**
 * La búsqueda del simulador (30/11/2026): por padrón o por nomenclatura, y
 * debajo los datos de la sepultura y el cálculo. Anda sin JavaScript (la
 * Server Action recibe el formulario común); con JavaScript, el foco va al
 * resultado o al error.
 */
export function BusquedaConcesion() {
  const [estado, enviar, pendiente] = useActionState<EstadoBusqueda, FormData>(accionBuscarConcesion, { tipo: "inicial" });
  // Controlados: React vacía los campos no controlados después de una acción.
  const [por, setPor] = useState<BuscarPor>("padron");
  const [valor, setValor] = useState("");
  const resultado = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (estado.tipo !== "inicial") resultado.current?.focus();
  }, [estado]);

  const hayError = estado.tipo === "error";

  return (
    <div className="space-y-5">
      <form action={enviar} aria-labelledby="titulo-busqueda" aria-busy={pendiente} className="space-y-4">
        <h2 id="titulo-busqueda" className="text-[1.1875rem] font-bold text-pub-titulo">
          Buscá tu sepultura
        </h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-pub-texto">Buscar por</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(
              [
                ["padron", "Padrón municipal"],
                ["nomenclatura", "Nomenclatura catastral"],
              ] as const
            ).map(([v, etiqueta]) => (
              <label key={v} className="flex min-h-11 cursor-pointer items-center gap-2 text-[0.9375rem] text-pub-texto">
                <input
                  type="radio"
                  name="por"
                  value={v}
                  checked={por === v}
                  onChange={() => setPor(v)}
                  className="h-5 w-5 accent-[var(--color-primario)]"
                />
                {etiqueta}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <label htmlFor="busqueda-valor" className="mb-1.5 block text-sm font-medium text-pub-texto">
              {por === "padron" ? "Número de padrón" : "Nomenclatura"}
            </label>
            <input
              id="busqueda-valor"
              name="valor"
              type="text"
              inputMode={por === "padron" ? "numeric" : "text"}
              autoComplete="off"
              spellCheck={false}
              required
              maxLength={40}
              placeholder={por === "padron" ? "900101" : "3-01-02-25-1"}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              aria-invalid={hayError ? true : undefined}
              aria-describedby={hayError ? "busqueda-error" : undefined}
              className={`${CAMPO_SIMULADOR} font-mono`}
            />
          </div>
          <button type="submit" disabled={pendiente} className={BOTON_SIMULADOR}>
            <Search className="h-4 w-4" aria-hidden="true" />
            {pendiente ? "Buscando…" : "Buscar"}
          </button>
        </div>
      </form>

      <div ref={resultado} tabIndex={-1} aria-live="polite" className="space-y-4 focus:outline-none">
        {estado.tipo === "error" ? (
          <p id="busqueda-error" role="alert" className="flex items-start gap-2 rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {estado.mensaje}
          </p>
        ) : null}
        {estado.tipo === "ok" ? (
          <>
            <DatosConcesion concesion={estado.concesion} />
            {estado.calculo.ok ? (
              <ResultadoSimulacion resultado={estado.calculo.resultado} nivel={3} id="resultado-busqueda" />
            ) : (
              <p role="alert" className="rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
                {estado.calculo.mensaje}
              </p>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}
