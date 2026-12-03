"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { CircleAlert, Clock, Search } from "lucide-react";
import { BOTON_SIMULADOR, CAMPO_SIMULADOR, DatosConcesion, ResultadoSimulacion } from "@/components/simulador-renovacion";
import type { BuscarPor, FormatoUbicacion } from "@/lib/dominio/publico/concesiones";
import { accionBuscarConcesion, type EstadoBusqueda } from "./acciones";

/**
 * La búsqueda del simulador (30/11/2026): por padrón o por nomenclatura, y
 * debajo los datos de la sepultura y el cálculo. Anda sin JavaScript (la
 * Server Action recibe el formulario común); con JavaScript, el foco va al
 * resultado o al error. Con la fuente de Dircem (03/12/2026, `formato`
 * jardin), la ubicación es sección-cuadro-lote ("IV-2-25"). `ejemploPadron`,
 * solo con los datos de prueba (uno de los ficticios): con datos reales, un
 * padrón de ejemplo sería el de alguien.
 */
export function BusquedaConcesion({ formato = "catastral", ejemploPadron }: { formato?: FormatoUbicacion; ejemploPadron?: string }) {
  const jardin = formato === "jardin";
  const [estado, enviar, pendiente] = useActionState<EstadoBusqueda, FormData>(accionBuscarConcesion, { tipo: "inicial" });
  // Controlados, y el formulario se envía a mano (onSubmit): React resetea el
  // formulario después de una acción.
  const [por, setPor] = useState<BuscarPor>("padron");
  const [valor, setValor] = useState("");
  const resultado = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (estado.tipo !== "inicial") resultado.current?.focus();
  }, [estado]);

  const hayError = estado.tipo === "error";

  return (
    <div className="space-y-5">
      <form
        action={enviar}
        onSubmit={(e) => {
          // Con JavaScript se envía a mano: después de `action` React resetea el
          // formulario y los radios controlados vuelven al primero en el DOM
          // (el estado sigue en «ubicación»), así la segunda búsqueda salía
          // como padrón. Sin JavaScript, el `action` de siempre.
          e.preventDefault();
          const datos = new FormData(e.currentTarget);
          startTransition(() => enviar(datos));
        }}
        aria-labelledby="titulo-busqueda"
        aria-busy={pendiente}
        className="space-y-4"
      >
        <h2 id="titulo-busqueda" className="text-[1.1875rem] font-bold text-pub-titulo">
          Buscá tu sepultura
        </h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-pub-texto">Buscar por</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {(
              [
                ["padron", "Padrón municipal"],
                ["nomenclatura", jardin ? "Ubicación (sección, cuadro y lote)" : "Nomenclatura catastral"],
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
              {por === "padron" ? "Número de padrón" : jardin ? "Sección-cuadro-lote" : "Nomenclatura"}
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
              placeholder={por === "padron" ? (ejemploPadron ?? "Solo números") : jardin ? "IV-2-25" : "3-01-02-25-1"}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              aria-invalid={hayError ? true : undefined}
              aria-describedby={hayError ? "busqueda-error" : undefined}
              className={`${CAMPO_SIMULADOR} font-mono`}
            />
          </div>
          <BotonBuscar
            key={estado.tipo === "error" && estado.espera ? estado.espera.marca : 0}
            pendiente={pendiente}
            espera={estado.tipo === "error" && estado.espera ? estado.espera.segundos : 0}
          />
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

/**
 * Buscar, o la cuenta regresiva cuando la fuente pidió esperar (el límite de
 * Dircem, 03/12/2026): mientras corre, el botón queda deshabilitado y nada se
 * reintenta solo. La `key` cambia con cada respuesta, así la cuenta arranca de
 * nuevo desde los segundos que mandó el servidor.
 */
function BotonBuscar({ pendiente, espera }: { pendiente: boolean; espera: number }) {
  const [restante, setRestante] = useState(espera);
  useEffect(() => {
    if (restante <= 0) return;
    const t = setTimeout(() => setRestante((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [restante]);
  return (
    <button type="submit" disabled={pendiente || restante > 0} className={BOTON_SIMULADOR}>
      {restante > 0 ? (
        <>
          <Clock className="h-4 w-4" aria-hidden="true" />
          Disponible en {Math.floor(restante / 60)}:{String(restante % 60).padStart(2, "0")}
        </>
      ) : (
        <>
          <Search className="h-4 w-4" aria-hidden="true" />
          {pendiente ? "Buscando…" : "Buscar"}
        </>
      )}
    </button>
  );
}
