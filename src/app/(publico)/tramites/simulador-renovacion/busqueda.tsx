"use client";

import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { Calculator, CircleAlert, Clock, Search } from "lucide-react";
import { BOTON_SIMULADOR, CAMPO_SIMULADOR, CampoFijo, DatosConcesion, ResultadoSimulacion } from "@/components/simulador-renovacion";
import type { BuscarPor, FormatoUbicacion } from "@/lib/dominio/publico/concesiones";
import { SECCIONES_JARDIN } from "@/lib/dominio/publico/renovacion";
import { SIMULADOR_RENOVACION } from "@/lib/presentacion/simulador-renovacion";
import { accionBuscarConcesion, type EstadoBusqueda } from "./acciones";

/**
 * La búsqueda del simulador (30/11/2026): por padrón o por nomenclatura, y
 * debajo los datos de la sepultura y el cálculo. Anda sin JavaScript (la
 * Server Action recibe el formulario común); con JavaScript, el foco va al
 * resultado o al error. Con la fuente de Dircem (03/12/2026, `formato`
 * jardin), la ubicación es sección-cuadro-lote ("IV-2-25"). `ejemploPadron`,
 * solo con los datos de prueba (uno de los ficticios): con datos reales, un
 * padrón de ejemplo sería el de alguien.
 *
 * 11/12/2026 (observaciones de la Dirección): con Dircem, la nomenclatura va
 * en campos separados, con el cementerio (Jardín Norte) y el tipo (sepultura)
 * fijos; al encontrarla se ven primero los datos, y el cálculo recién con
 * Calcular.
 */
export function BusquedaConcesion({ formato = "catastral", ejemploPadron }: { formato?: FormatoUbicacion; ejemploPadron?: string }) {
  const jardin = formato === "jardin";
  const [estado, enviar, pendiente] = useActionState<EstadoBusqueda, FormData>(accionBuscarConcesion, { tipo: "inicial" });
  // Controlados, y el formulario se envía a mano (onSubmit): React resetea el
  // formulario después de una acción.
  const [por, setPor] = useState<BuscarPor>("padron");
  const [valor, setValor] = useState("");
  const [seccion, setSeccion] = useState("");
  const [cuadro, setCuadro] = useState("");
  const [lote, setLote] = useState("");
  // La búsqueda para la que se tocó Calcular: con una búsqueda nueva, el cálculo se esconde solo.
  const [calculada, setCalculada] = useState<EstadoBusqueda | null>(null);
  const resultado = useRef<HTMLDivElement>(null);
  const calculo = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (estado.tipo !== "inicial") resultado.current?.focus();
  }, [estado]);
  useEffect(() => {
    if (calculada) calculo.current?.focus();
  }, [calculada]);

  const hayError = estado.tipo === "error";
  const enCampos = jardin && por === "nomenclatura";
  const mostrarCalculo = estado.tipo === "ok" && (estado.calcular || calculada === estado);
  const errorCampos = hayError ? { "aria-invalid": true as const, "aria-describedby": "busqueda-error" } : {};
  const boton = (
    <BotonBuscar
      key={estado.tipo === "error" && estado.espera ? estado.espera.marca : 0}
      pendiente={pendiente}
      espera={estado.tipo === "error" && estado.espera ? estado.espera.segundos : 0}
    />
  );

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
                ["nomenclatura", jardin ? "Nomenclatura (sección, cuadro y lote)" : "Nomenclatura catastral"],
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
        {enCampos ? (
          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
              <CampoFijo etiqueta="Cementerio" valor="Jardín Norte" />
              <div>
                <label htmlFor="busqueda-seccion" className="mb-1.5 block text-sm font-medium text-pub-texto">
                  Sección
                </label>
                <select
                  id="busqueda-seccion"
                  name="seccion"
                  required
                  value={seccion}
                  onChange={(e) => setSeccion(e.target.value)}
                  {...errorCampos}
                  className={CAMPO_SIMULADOR}
                >
                  <option value="" disabled>
                    Elegí
                  </option>
                  {SECCIONES_JARDIN.map((s) => (
                    <option key={s} value={s}>
                      {s}
                    </option>
                  ))}
                </select>
              </div>
              <CampoNumero id="busqueda-cuadro" nombre="cuadro" etiqueta="Cuadro" max={2} valor={cuadro} onCambio={setCuadro} extra={errorCampos} />
              <CampoNumero id="busqueda-lote" nombre="lote" etiqueta="Lote" max={4} valor={lote} onCambio={setLote} extra={errorCampos} />
              <CampoFijo etiqueta="Tipo" valor="Sepultura" />
            </div>
            {boton}
          </div>
        ) : (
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
                placeholder={por === "padron" ? (ejemploPadron ?? "Solo números") : "3-01-02-25-1"}
                value={valor}
                onChange={(e) => setValor(e.target.value)}
                {...errorCampos}
                className={`${CAMPO_SIMULADOR} font-mono`}
              />
            </div>
            {boton}
          </div>
        )}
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
            {mostrarCalculo ? (
              <div ref={calculo} tabIndex={-1} className="focus:outline-none">
                {estado.calculo.ok ? (
                  <ResultadoSimulacion resultado={estado.calculo.resultado} nivel={3} id="resultado-busqueda" />
                ) : (
                  <p role="alert" className="rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
                    {estado.calculo.mensaje}
                  </p>
                )}
              </div>
            ) : (
              // Sin JavaScript, vuelve a buscar con `calcular`; con JavaScript, muestra el cálculo que ya llegó.
              <form
                action={enviar}
                onSubmit={(e) => {
                  e.preventDefault();
                  setCalculada(estado);
                }}
                className="flex flex-col gap-3 rounded-xl border border-pub-info-borde bg-pub-superficie p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <input type="hidden" name="por" value={estado.por} />
                <input type="hidden" name="valor" value={estado.valor} />
                <input type="hidden" name="calcular" value="1" />
                <p className="text-[0.9375rem] text-pub-texto">{SIMULADOR_RENOVACION.verificarDatos}</p>
                <button type="submit" className={`${BOTON_SIMULADOR} shrink-0`}>
                  <Calculator className="h-4 w-4" aria-hidden="true" />
                  Calcular
                </button>
              </form>
            )}
          </>
        ) : null}
      </div>
    </div>
  );
}

/** Un número corto (cuadro, lote): solo dígitos, controlado. */
function CampoNumero({
  id,
  nombre,
  etiqueta,
  max,
  valor,
  onCambio,
  extra,
}: {
  id: string;
  nombre: string;
  etiqueta: string;
  max: number;
  valor: string;
  onCambio: (v: string) => void;
  extra: object;
}) {
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-pub-texto">
        {etiqueta}
      </label>
      <input
        id={id}
        name={nombre}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        required
        maxLength={max}
        value={valor}
        onChange={(e) => onCambio(e.target.value.replace(/\D/g, ""))}
        {...extra}
        className={`${CAMPO_SIMULADOR} font-mono`}
      />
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
