import { Calculator, CircleAlert, ClipboardList, FlaskConical, Info } from "lucide-react";
import type { ConcesionPublica } from "@/lib/dominio/publico/concesiones";
import { SECCIONES_JARDIN, type CalculoRenovacion, type ResultadoRenovacion } from "@/lib/dominio/publico/renovacion";
import { formatearFecha, formatearFechaHora } from "@/lib/fechas";
import { enlaceWhatsapp } from "@/lib/presentacion/enlaces";
import { formatearPesos, SIMULADOR_RENOVACION, textoPeriodos } from "@/lib/presentacion/simulador-renovacion";

/**
 * Las piezas del simulador de la renovación (30/11/2026,
 * /tramites/simulador-renovacion): el aviso de que está en prueba, el
 * cálculo a mano (un formulario GET: anda sin JavaScript y el resultado lo
 * arma el servidor), los datos de una concesión encontrada y el resultado.
 * Sin estado ni hooks: las usan la página y la búsqueda (busqueda.tsx, en el
 * navegador).
 *
 * Solo tokens `pub-*`: sirven en claro y en oscuro.
 */

const FOCO = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-pub-foco";
export const TARJETA_SIMULADOR = "rounded-pub-tarjeta border border-pub-borde bg-pub-superficie";
export const CAMPO_SIMULADOR =
  "w-full min-h-11 rounded-xl border border-pub-borde-control bg-pub-superficie px-3 py-2 text-[0.9375rem] text-pub-texto shadow-xs " +
  "placeholder:text-pub-texto-secundario transition-colors duration-150 hover:border-pub-texto-secundario " +
  `focus-visible:border-pub-foco ${FOCO} aria-invalid:border-pub-error aria-invalid:bg-pub-error-fondo`;
export const BOTON_SIMULADOR =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-primario bg-primario px-5 py-2 text-[0.9375rem] font-semibold text-white " +
  `transition-colors duration-150 hover:border-primario-oscuro hover:bg-primario-oscuro disabled:opacity-60 ${FOCO}`;
export const ENLACE_SIMULADOR = `rounded-sm font-semibold text-pub-enlace underline underline-offset-2 ${FOCO}`;

export function AvisoBeta() {
  return (
    <div role="note" className="flex items-start gap-3 rounded-pub-tarjeta border border-pub-info-borde bg-pub-seccion p-4">
      <Info className="mt-0.5 h-5 w-5 shrink-0 text-pub-enlace" aria-hidden="true" />
      <div className="space-y-1 text-[0.9375rem] text-pub-texto">
        <p className="font-semibold text-pub-titulo">{SIMULADOR_RENOVACION.avisoBeta}</p>
        <p className="text-pub-texto-secundario">{SIMULADOR_RENOVACION.alcance}</p>
      </div>
    </div>
  );
}

export function AvisoDatosDePrueba() {
  return (
    <p role="note" className="flex items-start gap-2 rounded-xl border border-pub-borde bg-pub-chip p-3 text-[0.875rem] text-pub-texto">
      <FlaskConical className="mt-0.5 h-4 w-4 shrink-0 text-pub-advertencia" aria-hidden="true" />
      {SIMULADOR_RENOVACION.datosDePrueba}
    </p>
  );
}

/** Un dato que no se elige (el cementerio, el tipo): con el aspecto de un campo, sin serlo. */
export function CampoFijo({ etiqueta, valor }: { etiqueta: string; valor: string }) {
  return (
    <div>
      <p className="mb-1.5 block text-sm font-medium text-pub-texto">{etiqueta}</p>
      <p className="flex min-h-11 items-center rounded-xl border border-pub-borde bg-pub-chip px-3 text-[0.9375rem] text-pub-texto">{valor}</p>
    </div>
  );
}

/**
 * El cálculo a mano: el cementerio (fijo, el Jardín), la sección y el último
 * vencimiento. GET a la misma página; el resultado va debajo.
 */
export function FormularioManual({
  seccion,
  vencimiento,
  error,
  titulo,
}: {
  seccion: string;
  vencimiento: string;
  error: Extract<CalculoRenovacion, { ok: false }> | null;
  titulo: string;
}) {
  const errorSeccion = error?.campo === "seccion";
  const errorVencimiento = error?.campo === "vencimiento";
  return (
    <form method="get" action={SIMULADOR_RENOVACION.ruta} aria-labelledby="titulo-manual" className="space-y-4">
      <h2 id="titulo-manual" className="text-[1.1875rem] font-bold text-pub-titulo">
        {titulo}
      </h2>
      <div className="grid gap-4 sm:grid-cols-3">
        <CampoFijo etiqueta="Cementerio" valor="Jardín Norte" />
        <div>
          <label htmlFor="simulador-seccion" className="mb-1.5 block text-sm font-medium text-pub-texto">
            Sección
          </label>
          <select
            id="simulador-seccion"
            name="seccion"
            required
            defaultValue={SECCIONES_JARDIN.includes(seccion.toUpperCase()) ? seccion.toUpperCase() : ""}
            aria-invalid={errorSeccion ? true : undefined}
            aria-describedby={errorSeccion ? "simulador-error" : undefined}
            className={CAMPO_SIMULADOR}
          >
            <option value="" disabled>
              Elegí la sección
            </option>
            {SECCIONES_JARDIN.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="simulador-vencimiento" className="mb-1.5 block text-sm font-medium text-pub-texto">
            Último vencimiento
          </label>
          <input
            id="simulador-vencimiento"
            name="vencimiento"
            type="date"
            required
            min="1950-01-01"
            defaultValue={vencimiento}
            aria-invalid={errorVencimiento ? true : undefined}
            aria-describedby={`simulador-vencimiento-ayuda${errorVencimiento ? " simulador-error" : ""}`}
            className={CAMPO_SIMULADOR}
          />
        </div>
      </div>
      <p id="simulador-vencimiento-ayuda" className="text-[0.8125rem] text-pub-texto-secundario">
        {SIMULADOR_RENOVACION.ayudaVencimiento}
      </p>
      {error ? (
        <p id="simulador-error" role="alert" className="flex items-start gap-2 rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
          <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {error.mensaje}
        </p>
      ) : null}
      <button type="submit" className={BOTON_SIMULADOR}>
        <Calculator className="h-4 w-4" aria-hidden="true" />
        Calcular
      </button>
    </form>
  );
}

/** Lo que se sabe de la concesión encontrada: ubicación, nada de personas. */
export function DatosConcesion({ concesion }: { concesion: ConcesionPublica }) {
  const ubicacion =
    concesion.ubicacion ?? [`Sección ${concesion.seccion}`, `Lote ${concesion.lote}`, concesion.numero ? `Número ${concesion.numero}` : ""].filter(Boolean).join(" · ");
  const filas = (
    [
      ["Cementerio", concesion.cementerio],
      ["Ubicación", ubicacion],
      ["Monumento", concesion.monumento],
      ["Nomenclatura catastral", concesion.nomenclatura],
      ["Padrón municipal", concesion.padron],
      ...(concesion.catastrales ?? []).map((d): [string, string] => [d.etiqueta, d.valor]),
      ["Último vencimiento", formatearFecha(concesion.ultimoVencimiento)],
    ] as [string, string][]
  ).filter(([, valor]) => valor !== "");
  return (
    <section aria-labelledby="titulo-concesion" className="rounded-xl border border-pub-borde bg-pub-seccion p-4">
      <h3 id="titulo-concesion" className="font-bold text-pub-titulo">
        Datos de la sepultura
      </h3>
      <dl className="mt-3 grid gap-x-6 gap-y-2 text-[0.9375rem] sm:grid-cols-2">
        {filas.map(([etiqueta, valor]) => (
          <div key={etiqueta}>
            <dt className="text-[0.8125rem] text-pub-texto-secundario">{etiqueta}</dt>
            <dd className="font-semibold text-pub-texto">{valor}</dd>
          </div>
        ))}
      </dl>
      {/* 03/12/2026: con los datos de Dircem, hasta cuándo están al día (lo pide su instructivo, §6.4). */}
      {concesion.datosAl !== undefined ? (
        <p className="mt-3 text-[0.8125rem] text-pub-texto-secundario">
          {concesion.datosAl ? `Datos al ${formatearFechaHora(new Date(concesion.datosAl))}` : "Datos al: sin dato"} · Fuente: Dirección de Cementerios.
        </p>
      ) : null}
    </section>
  );
}

/** El estado del contrato, los períodos con su importe y el total. */
export function ResultadoSimulacion({ resultado, nivel = 2, id }: { resultado: ResultadoRenovacion; nivel?: 2 | 3; id: string }) {
  const r = resultado;
  const vencidos = r.periodos.filter((p) => p.vencido).length;
  const Titulo = nivel === 2 ? "h2" : "h3";
  return (
    <section aria-labelledby={`${id}-titulo`} className={`p-5 shadow-pub sm:p-6 ${TARJETA_SIMULADOR}`}>
      <Titulo id={`${id}-titulo`} className="text-[1.1875rem] font-bold text-pub-titulo">
        Resultado de la simulación
      </Titulo>
      <p className="mt-2 text-[0.9375rem] text-pub-texto">
        {r.vencida ? (
          <>
            La concesión está <strong>vencida desde el {formatearFecha(r.ultimoVencimiento)}</strong>
            {vencidos > 0 ? `, con ${textoPeriodos(vencidos)} vencido${vencidos === 1 ? "" : "s"}` : ""}.
          </>
        ) : (
          <>
            La concesión está <strong>vigente hasta el {formatearFecha(r.ultimoVencimiento)}</strong>.
          </>
        )}{" "}
        Se renueva desde esa fecha, en períodos de 5 años.
      </p>
      <p className="mt-1 text-[0.875rem] text-pub-texto-secundario">
        Sección {r.seccion}: {r.sector.nombre} ({r.sector.secciones}).
        {r.sector.aValidar ? ` ${SIMULADOR_RENOVACION.aValidar}.` : ""}
      </p>

      <div className="mt-4">
        <table className="w-full border-collapse text-[0.9375rem]">
          <caption className="sr-only">Períodos a renovar</caption>
          <thead>
            <tr className="border-b border-pub-borde text-left text-[0.8125rem] text-pub-texto-secundario">
              <th scope="col" className="py-2 pr-3 font-medium">
                Período
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Vigencia
              </th>
              <th scope="col" className="py-2 text-right font-medium">
                Importe
              </th>
            </tr>
          </thead>
          <tbody>
            {r.periodos.map((p, i) => (
              <tr key={p.desde} className="border-b border-pub-borde">
                <td className="py-2 pr-3 text-pub-texto">
                  {i + 1}
                  {p.vencido ? <span className="mt-1 block w-fit rounded-full bg-pub-error-fondo px-2 py-0.5 text-[0.75rem] font-semibold text-pub-error sm:mt-0 sm:ml-2 sm:inline">Vencido</span> : null}
                </td>
                <td className="py-2 pr-3 text-pub-texto">
                  {formatearFecha(p.desde)} al {formatearFecha(p.hasta)}
                </td>
                <td className="py-2 text-right whitespace-nowrap tabular-nums text-pub-texto">{formatearPesos(r.importePorPeriodo)}</td>
              </tr>
            ))}
            {r.derechoOficina !== null ? (
              <tr className="border-b border-pub-borde">
                <td colSpan={2} className="py-2 pr-3 text-pub-texto">
                  Derecho de oficina
                </td>
                <td className="py-2 text-right whitespace-nowrap tabular-nums text-pub-texto">{formatearPesos(r.derechoOficina)}</td>
              </tr>
            ) : null}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2} className="pt-3 pr-3 text-left font-bold text-pub-titulo">
                Total estimado de contado
              </th>
              <td className="pt-3 text-right text-[1.1875rem] font-bold whitespace-nowrap tabular-nums text-pub-titulo" data-total="">
                {formatearPesos(r.total)}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="mt-4 rounded-xl bg-pub-chip p-3 text-[0.9375rem] text-pub-texto">
        Pagando {r.periodos.length === 1 ? "este período" : `los ${textoPeriodos(r.periodos.length)}`}, la concesión queda vigente hasta el{" "}
        <strong>{formatearFecha(r.nuevoVencimiento)}</strong>.
      </p>
    </section>
  );
}

/**
 * Lo que hay que presentar para renovar (16/12/2026, el documento de la
 * Dirección). Los pedidos por WhatsApp llevan el enlace con su mensaje.
 */
export function RequisitosRenovacion({ telefono }: { telefono: string }) {
  const { personas, juridicas } = SIMULADOR_RENOVACION.requisitos;
  const lista = "mt-2 list-disc space-y-1.5 pl-[18px] text-[0.9375rem] text-pub-texto marker:text-pub-enlace";
  return (
    <section id="requisitos" aria-labelledby="titulo-requisitos" className={`scroll-mt-24 p-5 sm:p-6 ${TARJETA_SIMULADOR}`}>
      <h2 id="titulo-requisitos" className="flex items-center gap-2 text-[1.0625rem] font-bold text-pub-titulo">
        <ClipboardList className="h-5 w-5 shrink-0 text-pub-enlace" aria-hidden="true" />
        Requisitos para renovar
      </h2>
      <ul className={lista}>
        {personas.map((r) => {
          const enlace = "whatsapp" in r ? enlaceWhatsapp(telefono, r.whatsapp.mensaje) : null;
          return (
            <li key={r.texto}>
              {r.texto}
              {"whatsapp" in r ? (
                <span className="text-pub-texto-secundario">
                  {" "}
                  {r.whatsapp.aviso}{" "}
                  {enlace ? (
                    <a href={enlace} target="_blank" rel="noopener noreferrer" className={ENLACE_SIMULADOR}>
                      {telefono}
                    </a>
                  ) : (
                    <strong className="text-pub-titulo">{telefono}</strong>
                  )}
                  .
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      <h3 className="mt-4 text-[0.9375rem] font-bold text-pub-titulo">Si el titular es una persona jurídica (asociación o sociedad), además:</h3>
      <ul className={lista}>
        {juridicas.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </section>
  );
}

export function QueNoIncluye() {
  return (
    <section aria-labelledby="titulo-no-incluye" className={`p-5 sm:p-6 ${TARJETA_SIMULADOR}`}>
      <h2 id="titulo-no-incluye" className="text-[1.0625rem] font-bold text-pub-titulo">
        Lo que el simulador no calcula
      </h2>
      <ul className="mt-2 list-disc space-y-1 pl-[18px] text-[0.9375rem] text-pub-texto-secundario marker:text-pub-enlace">
        {SIMULADOR_RENOVACION.noIncluye.map((t) => (
          <li key={t}>{t}</li>
        ))}
      </ul>
    </section>
  );
}
