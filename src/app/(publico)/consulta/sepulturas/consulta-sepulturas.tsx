"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, CircleAlert, Clock, Search } from "lucide-react";
import { BOTON_SIMULADOR, CAMPO_SIMULADOR, ENLACE_SIMULADOR } from "@/components/simulador-renovacion";
import {
  CEMENTERIOS_DIRCEM,
  etiquetaCementerio,
  etiquetaMonumento,
  expedienteValido,
  ID_NICHO,
  ID_NORTE,
  PADRON_MAXIMO,
  rotulos,
  TAMANOS_NICHO,
  TIPOS_MONUMENTO_DIRCEM,
  type Busqueda,
  type Estado,
  type Monumento,
  type Problema,
  type ResultadoBusqueda,
  type Ubicacion,
} from "@/lib/dircem/contrato";
import { formatearFecha, formatearFechaHora } from "@/lib/fechas";

/**
 * La consulta de sepulturas (03/12/2026; docs/dircem.md): el formulario
 * «Buscar por», la lista de resultados y la ficha, con los datos oficiales de
 * Dircem. Sale de la pantalla de referencia del kit de Dircem
 * (app/consulta/Consulta.tsx), con el diseño del sitio y lo que el
 * instructivo pide conservar: los rótulos de la ubicación, «Datos al», la
 * espera con cuenta regresiva cuando hay demasiadas consultas (sin reintentar
 * solo) y «—» o «Sin dato» cuando falta un dato.
 *
 * El navegador solo habla con /api/dircem/* de este sitio. La `ref` de cada
 * resultado vive en el estado de React: no se muestra, no va en la URL ni se
 * guarda, y vence a los 15 minutos.
 */

type Modo = "padron" | "nomenclatura" | "expediente";

const MODOS: readonly [Modo, string][] = [
  ["padron", "Padrón"],
  ["nomenclatura", "Ubicación"],
  ["expediente", "Expediente"],
];

const ETIQUETA = "mb-1.5 block text-sm font-medium text-pub-texto";
const TARJETA = "rounded-pub-tarjeta border border-pub-borde bg-pub-superficie p-5 shadow-pub sm:p-6";

const valor = (v: string | number | null | undefined): string => (v === null || v === undefined || v === "" ? "—" : String(v));
const fecha = (iso: string | null): string => (iso ? formatearFecha(iso) : "—");
const ubicacionEnTexto = (u: Ubicacion): string => u.map((x) => `${x.etiqueta} ${valor(x.valor)}`).join(" · ");

/** «Datos al 30/11/2026 18:00», en hora de Tucumán. */
function textoDatosAl(iso: string | null | undefined): string {
  if (!iso) return "Datos al: sin dato";
  return `Datos al ${formatearFechaHora(new Date(iso))}`;
}

type Respuesta<T> = { ok: true; datos: T } | { ok: false; problema: Problema; reintento: number };

async function pedir<T>(url: string, cuerpo?: unknown): Promise<Respuesta<T>> {
  let r: Response;
  try {
    r = await fetch(
      url,
      cuerpo === undefined
        ? { cache: "no-store" }
        : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(cuerpo), cache: "no-store" },
    );
  } catch {
    return { ok: false, problema: { type: "about:blank", title: "Error", status: 503, codigo: "sin_conexion", detail: "" }, reintento: 0 };
  }
  if (r.ok) return { ok: true, datos: (await r.json()) as T };
  let problema: Problema;
  try {
    problema = (await r.json()) as Problema;
  } catch {
    problema = { type: "about:blank", title: "Error", status: r.status, codigo: "error", detail: "" };
  }
  return { ok: false, problema, reintento: Number(r.headers.get("Retry-After") ?? "0") || 0 };
}

const soloDigitos = (s: string, max: number) => s.replace(/\D/g, "").slice(0, max);

export function ConsultaSepulturas() {
  const [modo, setModo] = useState<Modo>("padron");
  const [padron, setPadron] = useState("");
  const [expediente, setExpediente] = useState("");
  const [nom, setNom] = useState({ cementerio_id: 3, tipo_monumento_id: 1, cuadro: "", zona: "", lote: "" });
  const [lista, setLista] = useState<ResultadoBusqueda | null>(null);
  const [ficha, setFicha] = useState<Monumento | null>(null);
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [espera, setEspera] = useState(0);
  const [cargando, setCargando] = useState(false);
  const [estado, setEstado] = useState<Estado | null>(null);
  const resultado = useRef<HTMLDivElement>(null);

  useEffect(() => {
    void pedir<Estado>("/api/dircem/estado").then((r) => {
      if (r.ok) setEstado(r.datos);
    });
  }, []);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  function manejarProblema(p: Problema, reintento: number) {
    if (p.status === 429) {
      setEspera(Math.max(reintento, 1));
      setMensaje("Servidor ocupado, intente más tarde.");
    } else if (p.status === 404) {
      setMensaje("La consulta venció: buscá de nuevo.");
      setFicha(null);
      setLista(null);
    } else if (p.status === 400) {
      setMensaje("Revisá los datos de la búsqueda.");
    } else {
      setMensaje("El servicio no está disponible en este momento. Probá de nuevo más tarde.");
    }
  }

  function armarBusqueda(): Busqueda | null {
    if (modo === "padron") {
      const n = Number(padron);
      return padron !== "" && Number.isInteger(n) && n >= 1 && n <= PADRON_MAXIMO ? { tipo: "padron", padron: n } : null;
    }
    if (modo === "expediente") {
      const e = expediente.trim();
      return expedienteValido(e) ? { tipo: "expediente", expediente: e } : null;
    }
    if (nom.cuadro === "" || nom.zona === "" || nom.lote === "") return null;
    const [cuadro, zona, lote] = [Number(nom.cuadro), Number(nom.zona), Number(nom.lote)];
    if (cuadro > 99 || zona > 99 || lote > 9999) return null;
    return { tipo: "nomenclatura", cementerio_id: nom.cementerio_id, tipo_monumento_id: nom.tipo_monumento_id, cuadro, zona, lote };
  }

  async function buscar(e: React.FormEvent) {
    e.preventDefault();
    if (cargando || espera > 0) return;
    setMensaje(null);
    setFicha(null);
    const b = armarBusqueda();
    if (!b) {
      setMensaje(
        modo === "expediente"
          ? "Escribí el expediente como número/año, por ejemplo 12345/24."
          : modo === "padron"
            ? "Escribí el número de padrón (solo números)."
            : "Completá los tres campos de la ubicación.",
      );
      return;
    }
    setCargando(true);
    const r = await pedir<ResultadoBusqueda>("/api/dircem/buscar", b);
    setCargando(false);
    if (!r.ok) {
      setLista(null);
      manejarProblema(r.problema, r.reintento);
    } else {
      setLista(r.datos);
      if (r.datos.resultados.length === 0) setMensaje("No se encontraron resultados. Revisá los datos o probá buscar de otra forma.");
    }
    resultado.current?.focus();
  }

  async function verFicha(ref: string) {
    if (cargando || espera > 0) return;
    setMensaje(null);
    setCargando(true);
    const r = await pedir<Monumento>("/api/dircem/ficha", { ref });
    setCargando(false);
    if (!r.ok) manejarProblema(r.problema, r.reintento);
    else setFicha(r.datos);
    resultado.current?.focus();
  }

  const [r1, r2, r3] = rotulos(nom.cementerio_id, nom.tipo_monumento_id);
  const conTamano = nom.cementerio_id === ID_NORTE && nom.tipo_monumento_id === ID_NICHO;
  const bloqueado = cargando || espera > 0;
  const datosAl = ficha?.datos_al ?? lista?.datos_al ?? estado?.datos_al;

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <form onSubmit={buscar} aria-labelledby="titulo-busqueda" aria-busy={cargando} className={`space-y-4 ${TARJETA}`}>
        <h2 id="titulo-busqueda" className="text-[1.1875rem] font-bold text-pub-titulo">
          Buscá la sepultura
        </h2>
        <fieldset>
          <legend className="mb-1.5 text-sm font-medium text-pub-texto">Buscar por</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-2">
            {MODOS.map(([m, etiqueta]) => (
              <label key={m} className="flex min-h-11 cursor-pointer items-center gap-2 text-[0.9375rem] text-pub-texto">
                <input
                  type="radio"
                  name="modo"
                  value={m}
                  checked={modo === m}
                  onChange={() => {
                    setModo(m);
                    setMensaje(null);
                  }}
                  className="h-5 w-5 accent-[var(--color-primario)]"
                />
                {etiqueta}
              </label>
            ))}
          </div>
        </fieldset>

        {modo === "padron" ? (
          <div>
            <label htmlFor="dircem-padron" className={ETIQUETA}>
              Número de padrón
            </label>
            <input
              id="dircem-padron"
              inputMode="numeric"
              autoComplete="off"
              maxLength={8}
              value={padron}
              onChange={(e) => setPadron(soloDigitos(e.target.value, 8))}
              className={`${CAMPO_SIMULADOR} font-mono`}
            />
          </div>
        ) : null}

        {modo === "expediente" ? (
          <div>
            <label htmlFor="dircem-expediente" className={ETIQUETA}>
              Expediente de la Dirección (número/año)
            </label>
            <input
              id="dircem-expediente"
              autoComplete="off"
              spellCheck={false}
              placeholder="12345/24"
              maxLength={11}
              value={expediente}
              onChange={(e) => setExpediente(e.target.value)}
              className={`${CAMPO_SIMULADOR} font-mono`}
            />
          </div>
        ) : null}

        {modo === "nomenclatura" ? (
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="dircem-cementerio" className={ETIQUETA}>
                Cementerio
              </label>
              <select
                id="dircem-cementerio"
                value={nom.cementerio_id}
                onChange={(e) => setNom({ ...nom, cementerio_id: Number(e.target.value), zona: "" })}
                className={CAMPO_SIMULADOR}
              >
                {CEMENTERIOS_DIRCEM.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="dircem-tipo" className={ETIQUETA}>
                Tipo de monumento
              </label>
              <select
                id="dircem-tipo"
                value={nom.tipo_monumento_id}
                onChange={(e) => setNom({ ...nom, tipo_monumento_id: Number(e.target.value), zona: "" })}
                className={CAMPO_SIMULADOR}
              >
                {TIPOS_MONUMENTO_DIRCEM.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.etiqueta}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-3 gap-3 sm:col-span-2">
              <div>
                <label htmlFor="dircem-cuadro" className={ETIQUETA}>
                  {r1}
                </label>
                <input
                  id="dircem-cuadro"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={2}
                  value={nom.cuadro}
                  onChange={(e) => setNom({ ...nom, cuadro: soloDigitos(e.target.value, 2) })}
                  className={`${CAMPO_SIMULADOR} font-mono`}
                />
              </div>
              <div>
                <label htmlFor="dircem-zona" className={ETIQUETA}>
                  {r2}
                </label>
                {conTamano ? (
                  <select id="dircem-zona" value={nom.zona} onChange={(e) => setNom({ ...nom, zona: e.target.value })} className={CAMPO_SIMULADOR}>
                    <option value="">Elegí</option>
                    {TAMANOS_NICHO.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.etiqueta}
                      </option>
                    ))}
                  </select>
                ) : (
                  <input
                    id="dircem-zona"
                    inputMode="numeric"
                    autoComplete="off"
                    maxLength={2}
                    value={nom.zona}
                    onChange={(e) => setNom({ ...nom, zona: soloDigitos(e.target.value, 2) })}
                    className={`${CAMPO_SIMULADOR} font-mono`}
                  />
                )}
              </div>
              <div>
                <label htmlFor="dircem-lote" className={ETIQUETA}>
                  {r3}
                </label>
                <input
                  id="dircem-lote"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  value={nom.lote}
                  onChange={(e) => setNom({ ...nom, lote: soloDigitos(e.target.value, 4) })}
                  className={`${CAMPO_SIMULADOR} font-mono`}
                />
              </div>
            </div>
            {nom.cementerio_id === 3 ? (
              <p className="text-[0.8125rem] text-pub-texto-secundario sm:col-span-2">En el Jardín, la sección va en números: IV es 4.</p>
            ) : null}
          </div>
        ) : null}

        <button type="submit" disabled={bloqueado} className={BOTON_SIMULADOR}>
          {espera > 0 ? (
            <>
              <Clock className="h-4 w-4" aria-hidden="true" />
              Disponible en {Math.floor(espera / 60)}:{String(espera % 60).padStart(2, "0")}
            </>
          ) : (
            <>
              <Search className="h-4 w-4" aria-hidden="true" />
              {cargando ? "Buscando…" : "Buscar"}
            </>
          )}
        </button>
      </form>

      <div ref={resultado} tabIndex={-1} aria-live="polite" className="space-y-4 focus:outline-none">
        {mensaje ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {mensaje}
          </p>
        ) : null}

        {lista && lista.resultados.length > 0 && !ficha ? (
          <section aria-labelledby="titulo-resultados" className={TARJETA}>
            <h2 id="titulo-resultados" className="text-[1.0625rem] font-bold text-pub-titulo">
              Resultados
            </h2>
            {lista.truncado ? <p className="mt-2 text-sm text-pub-texto-secundario">Hay más resultados: afiná la búsqueda.</p> : null}
            <ul className="mt-3 divide-y divide-pub-borde">
              {lista.resultados.map((r, i) => (
                <li key={`${i}-${r.ref.slice(-12)}`}>
                  <button
                    type="button"
                    onClick={() => void verFicha(r.ref)}
                    disabled={bloqueado}
                    className="flex min-h-11 w-full flex-col items-start gap-0.5 rounded-lg px-2 py-2.5 text-left hover:bg-pub-seccion focus-visible:outline-2 focus-visible:outline-pub-foco disabled:opacity-60"
                  >
                    <span className="font-semibold text-pub-titulo">
                      {r.tipo_monumento ? etiquetaMonumento(r.tipo_monumento) : "—"} · {r.cementerio ? etiquetaCementerio(r.cementerio) : "—"}
                    </span>
                    <span className="text-[0.9375rem] text-pub-texto-secundario">{ubicacionEnTexto(r.ubicacion) || "—"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {ficha ? <Ficha ficha={ficha} onVolver={lista && lista.resultados.length > 0 ? () => setFicha(null) : null} /> : null}
      </div>

      <p className="text-[0.8125rem] text-pub-texto-secundario">
        {textoDatosAl(datosAl)}
        {estado?.estado === "degradado" ? " · los datos podrían no estar actualizados" : ""}. Fuente: Dirección de Cementerios.
      </p>
    </div>
  );
}

function Ficha({ ficha, onVolver }: { ficha: Monumento; onVolver: (() => void) | null }) {
  const contrato =
    ficha.fecha_contrato === null && ficha.anios_contrato === null
      ? "Sin dato"
      : `Desde el ${fecha(ficha.fecha_contrato)}, por ${ficha.anios_contrato === null ? "—" : `${ficha.anios_contrato} años`}`;
  const filas: [string, string][] = [
    ["Ubicación", ubicacionEnTexto(ficha.ubicacion) || "—"],
    ["Padrón", valor(ficha.padron)],
    ["Estado del trámite", ficha.estado_tramite?.texto || "Sin dato"],
    ["Contrato vigente", contrato],
    ["Expediente", ficha.expediente === null && ficha.fecha_expediente === null ? "—" : `${valor(ficha.expediente)} · ${fecha(ficha.fecha_expediente)}`],
    ["Título", `${valor(ficha.titulo)} · ${fecha(ficha.fecha_titulo)}`],
    ["Libro y folio", `Libro ${valor(ficha.libro)} · Folio ${valor(ficha.folio)}`],
  ];
  return (
    <section aria-labelledby="titulo-ficha" className={TARJETA}>
      {onVolver ? (
        <button type="button" onClick={onVolver} className={`mb-3 inline-flex items-center gap-1 text-sm ${ENLACE_SIMULADOR}`}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          Volver a los resultados
        </button>
      ) : null}
      <h2 id="titulo-ficha" className="text-[1.1875rem] font-bold text-pub-titulo">
        {ficha.tipo_monumento ? etiquetaMonumento(ficha.tipo_monumento) : "—"} · {ficha.cementerio ? etiquetaCementerio(ficha.cementerio) : "—"}
      </h2>
      {ficha.avisos.length > 0 ? (
        <ul className="mt-3 space-y-1 rounded-xl border border-pub-borde bg-pub-chip p-3 text-sm text-pub-texto">
          {ficha.avisos.map((a) => (
            <li key={a.codigo}>{a.texto || a.codigo}</li>
          ))}
        </ul>
      ) : null}
      <dl className="mt-4 grid gap-x-6 gap-y-3 text-[0.9375rem] sm:grid-cols-2">
        {filas.map(([etiqueta, v]) => (
          <div key={etiqueta}>
            <dt className="text-[0.8125rem] text-pub-texto-secundario">{etiqueta}</dt>
            <dd className="font-semibold text-pub-texto">{v}</dd>
          </div>
        ))}
      </dl>

      <h3 className="mt-6 font-bold text-pub-titulo">Historial</h3>
      {ficha.historial.length === 0 ? (
        <p className="mt-2 text-[0.9375rem] text-pub-texto-secundario">Sin movimientos registrados.</p>
      ) : (
        <div className="mt-2 overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-pub-borde text-pub-texto-secundario">
                <th scope="col" className="py-2 pr-3 font-medium">Novedad</th>
                <th scope="col" className="py-2 pr-3 font-medium">Trámite</th>
                <th scope="col" className="py-2 pr-3 font-medium">Contrato</th>
                <th scope="col" className="py-2 pr-3 font-medium">Años</th>
                <th scope="col" className="py-2 pr-3 font-medium">Vence</th>
                <th scope="col" className="py-2 pr-3 font-medium">Expediente</th>
                <th scope="col" className="py-2 font-medium">Resolución</th>
              </tr>
            </thead>
            <tbody>
              {ficha.historial.map((m, i) => (
                <tr key={i} className="border-b border-pub-borde text-pub-texto last:border-0">
                  <td className="py-2 pr-3">{m.fecha_novedad ? formatearFecha(new Date(m.fecha_novedad)) : "—"}</td>
                  <td className="py-2 pr-3">{m.tipos_tramite.join(" + ") || "—"}</td>
                  <td className="py-2 pr-3">{fecha(m.fecha_contrato)}</td>
                  <td className="py-2 pr-3">{valor(m.anios)}</td>
                  <td className="py-2 pr-3">{fecha(m.fecha_vencimiento)}</td>
                  <td className="py-2 pr-3">
                    {valor(m.expediente)}
                    {m.fecha_expediente ? ` (${fecha(m.fecha_expediente)})` : ""}
                  </td>
                  <td className="py-2">
                    {valor(m.resolucion)}
                    {m.fecha_resolucion ? ` (${fecha(m.fecha_resolucion)})` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
