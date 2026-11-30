"use client";

import { useState } from "react";
import { FileUp, Pencil, Plus, Trash2 } from "lucide-react";
import { AvisoError } from "@/components/aviso-error";
import { Dialogo } from "@/components/dialogo";
import {
  atributosCampo,
  Campo,
  CLASE_BOTON_COMPACTO,
  CLASE_BOTON_COMPACTO_PELIGRO,
  CLASE_BOTON_PRIMARIO,
  CLASE_BOTON_SECUNDARIO,
  CLASE_CONTROL,
  MensajeError,
} from "@/components/formulario";
import type { FilaConcesion } from "@/lib/dominio/concesiones";
import { ENCABEZADO_CSV, LARGOS_CONCESION, MAXIMO_FILAS_CSV } from "@/lib/dominio/concesiones/validacion";
import { SECCIONES_JARDIN } from "@/lib/dominio/publico/renovacion";
import { formatearFecha } from "@/lib/fechas";
import type { EntradaConcesionesAdmin } from "@/lib/presentacion/acciones-concesiones";
import { MAXIMO_CSV_CARACTERES } from "@/lib/presentacion/acciones-concesiones";
import { idDeCampo, type EstadoError } from "@/lib/presentacion/errores";
import { AvisoHecho, DialogoConfirmar, erroresDe, useAccion } from "../piezas";
import { accionConcesiones } from "./acciones";

/**
 * Lo interactivo de /admin/concesiones (30/11/2026): la tabla, el alta y la
 * modificación en un diálogo, la baja con confirmación y la importación de un
 * CSV. Las reglas (formas, repetidos) son del dominio, que devuelve cada error
 * en su campo o, en el CSV, con su línea.
 */

const RUTA = "/admin/concesiones";

function useEnviar(onHecho: (m: string) => void) {
  const accion = useAccion();
  return { ...accion, guardar: (entrada: EntradaConcesionesAdmin) => accion.enviar(() => accionConcesiones(entrada), (r) => onHecho(r.mensaje)) };
}

function ubicacion(c: FilaConcesion): string {
  return [`Sección ${c.seccion}`, `Lote ${c.lote}`, c.numero ? `N° ${c.numero}` : ""].filter(Boolean).join(" · ");
}

export function PantallaConcesiones({ filas, bajas, total }: { filas: readonly FilaConcesion[]; bajas: boolean; total: number }) {
  const [editando, setEditando] = useState<FilaConcesion | "nueva" | null>(null);
  const [importando, setImportando] = useState(false);
  const [quitando, setQuitando] = useState<FilaConcesion | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const baja = useAccion();
  const listo = (m: string) => {
    setEditando(null);
    setImportando(false);
    setQuitando(null);
    setHecho(m);
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-texto-secundario" aria-live="polite">
          {total === 0 ? "" : bajas ? `${total} dadas de baja` : total === 1 ? "1 concesión" : `${total} concesiones`}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-haspopup="dialog" onClick={() => setImportando(true)} className={CLASE_BOTON_SECUNDARIO}>
            <FileUp className="h-4 w-4" aria-hidden="true" />
            Importar CSV
          </button>
          <button type="button" aria-haspopup="dialog" onClick={() => setEditando("nueva")} className={CLASE_BOTON_PRIMARIO}>
            <Plus className="h-4 w-4" aria-hidden="true" />
            Nueva concesión
          </button>
        </div>
      </div>
      <AvisoHecho mensaje={hecho} />

      {filas.length === 0 ? (
        <p className="tarjeta px-4 py-3 text-sm text-texto-secundario">
          {bajas ? "No hay concesiones dadas de baja con ese filtro." : "No hay concesiones cargadas con ese filtro. Cargalas de a una o importá un CSV."}
        </p>
      ) : (
        <div className="tarjeta relative @container overflow-x-auto">
          <table className="tabla-datos tabla-apilable-amplia">
            <caption className="sr-only">Concesiones</caption>
            <thead>
              <tr>
                <th scope="col" className="font-medium">Padrón</th>
                <th scope="col" className="font-medium">Nomenclatura</th>
                <th scope="col" className="font-medium">Ubicación</th>
                <th scope="col" className="font-medium">Último vencimiento</th>
                {bajas ? null : (
                  <th scope="col" className="font-medium">
                    <span className="sr-only">Acciones</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {filas.map((c) => (
                <tr key={c.id} className={c.activa ? "" : "text-texto-secundario"}>
                  <th scope="row" className="font-mono font-normal">
                    {c.padron}
                  </th>
                  <td data-etiqueta="Nomenclatura" className="font-mono">
                    {c.nomenclatura ?? "—"}
                  </td>
                  <td data-etiqueta="Ubicación">{ubicacion(c)}</td>
                  <td data-etiqueta="Último vencimiento">{formatearFecha(c.ultimoVencimiento)}</td>
                  {bajas ? null : (
                    <td>
                      <div className="flex flex-wrap gap-1.5">
                        <button type="button" aria-haspopup="dialog" onClick={() => setEditando(c)} className={CLASE_BOTON_COMPACTO}>
                          <Pencil className="h-4 w-4" aria-hidden="true" />
                          Modificar<span className="sr-only"> el padrón {c.padron}</span>
                        </button>
                        <button type="button" aria-haspopup="dialog" onClick={() => setQuitando(c)} className={CLASE_BOTON_COMPACTO_PELIGRO}>
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                          Dar de baja<span className="sr-only"> el padrón {c.padron}</span>
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {editando ? <DialogoConcesion c={editando === "nueva" ? null : editando} onCerrar={() => setEditando(null)} onHecho={listo} /> : null}
      {importando ? <DialogoImportar onCerrar={() => setImportando(false)} onHecho={listo} /> : null}
      {quitando ? (
        <DialogoConfirmar
          titulo="Dar de baja la concesión"
          textoBoton="Dar de baja"
          motivo="opcional"
          peligro
          pendiente={baja.pendiente}
          error={baja.error}
          recargar={RUTA}
          onCerrar={() => setQuitando(null)}
          onConfirmar={(motivo) => baja.enviar(() => accionConcesiones({ accion: "baja", id: quitando.id, motivo }), (r) => listo(r.mensaje))}
        >
          <p>
            El padrón <strong>{quitando.padron}</strong> ({ubicacion(quitando)}) deja de aparecer en el simulador. Se puede volver a cargar después.
          </p>
        </DialogoConfirmar>
      ) : null}
    </div>
  );
}

function Texto({
  ruta,
  etiqueta,
  valor,
  poner,
  error,
  max,
  obligatorio = false,
  ayuda,
  autofoco = false,
  mono = false,
}: {
  ruta: string;
  etiqueta: string;
  valor: string;
  poner: (v: string) => void;
  error: EstadoError | null;
  max: number;
  obligatorio?: boolean;
  ayuda?: string;
  autofoco?: boolean;
  mono?: boolean;
}) {
  const errores = erroresDe(error, ruta);
  return (
    <Campo ruta={ruta} etiqueta={etiqueta} obligatorio={obligatorio} errores={errores} ayuda={ayuda}>
      <input
        {...atributosCampo(ruta, errores, ayuda ? `${idDeCampo(ruta)}-ayuda` : undefined)}
        type="text"
        maxLength={max}
        value={valor}
        onChange={(e) => poner(e.target.value)}
        autoComplete="off"
        spellCheck={false}
        data-autofocus={autofoco ? true : undefined}
        className={`${CLASE_CONTROL}${mono ? " font-mono" : ""}`}
      />
    </Campo>
  );
}

function DialogoConcesion({ c, onCerrar, onHecho }: { c: FilaConcesion | null; onCerrar: () => void; onHecho: (m: string) => void }) {
  const { pendiente, error, guardar } = useEnviar(onHecho);
  const [padron, setPadron] = useState(c?.padron ?? "");
  const [nomenclatura, setNomenclatura] = useState(c?.nomenclatura ?? "");
  const [seccion, setSeccion] = useState(c?.seccion ?? "");
  const [lote, setLote] = useState(c?.lote ?? "");
  const [numero, setNumero] = useState(c?.numero ?? "");
  const [vencimiento, setVencimiento] = useState(c?.ultimoVencimiento ?? "");
  const [motivo, setMotivo] = useState("");
  const erroresSeccion = erroresDe(error, "seccion");
  const erroresVencimiento = erroresDe(error, "ultimoVencimiento");
  return (
    <Dialogo titulo={c ? `Modificar el padrón ${c.padron}` : "Nueva concesión"} onCerrar={onCerrar} ocupado={pendiente}>
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          guardar({
            accion: "guardar",
            datos: { id: c?.id ?? null, padron, nomenclatura, seccion, lote, numero, ultimoVencimiento: vencimiento },
            motivo,
          });
        }}
      >
        <p className="text-sm text-texto-secundario">Cementerio Jardín Norte · Sepultura.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          <Texto ruta="padron" etiqueta="Padrón municipal" valor={padron} poner={setPadron} error={error} max={LARGOS_CONCESION.padron} obligatorio autofoco mono />
          <Texto
            ruta="nomenclatura"
            etiqueta="Nomenclatura catastral"
            valor={nomenclatura}
            poner={setNomenclatura}
            error={error}
            max={LARGOS_CONCESION.nomenclatura}
            ayuda="Opcional. Por ejemplo 3-01-02-25-1."
            mono
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-3">
          <Campo ruta="seccion" etiqueta="Sección" obligatorio errores={erroresSeccion}>
            <select {...atributosCampo("seccion", erroresSeccion)} value={seccion} onChange={(e) => setSeccion(e.target.value)} className={CLASE_CONTROL}>
              <option value="">Elegí</option>
              {SECCIONES_JARDIN.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </Campo>
          <Texto ruta="lote" etiqueta="Lote" valor={lote} poner={setLote} error={error} max={LARGOS_CONCESION.lote} obligatorio />
          <Texto ruta="numero" etiqueta="Número" valor={numero} poner={setNumero} error={error} max={LARGOS_CONCESION.numero} />
        </div>
        <Campo ruta="ultimoVencimiento" etiqueta="Último vencimiento" obligatorio errores={erroresVencimiento} ayuda="La fecha hasta la que está pagada la concesión.">
          <input
            {...atributosCampo("ultimoVencimiento", erroresVencimiento, `${idDeCampo("ultimoVencimiento")}-ayuda`)}
            type="date"
            min="1950-01-01"
            value={vencimiento}
            onChange={(e) => setVencimiento(e.target.value)}
            className={`${CLASE_CONTROL} max-w-48`}
          />
        </Campo>
        <Campo ruta="motivo" etiqueta="Motivo (opcional)" ayuda="Queda en la auditoría junto con el cambio">
          <input {...atributosCampo("motivo", undefined, "campo-motivo-ayuda")} type="text" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={CLASE_CONTROL} />
        </Campo>
        {error ? <AvisoError error={error} recargar={RUTA} yaMostradas={["padron", "nomenclatura", "seccion", "lote", "numero", "ultimoVencimiento"]} /> : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-borde pt-3">
          <button type="button" onClick={onCerrar} disabled={pendiente} className={CLASE_BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button type="submit" disabled={pendiente} className={CLASE_BOTON_PRIMARIO}>
            {pendiente ? "Un momento…" : c ? "Guardar" : "Cargar"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

/** El texto del archivo: UTF-8 o, si no lo es (un CSV de Excel en Windows), Windows-1252. */
async function leerArchivo(archivo: File): Promise<string> {
  const bytes = await archivo.arrayBuffer();
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("windows-1252").decode(bytes);
  }
}

function DialogoImportar({ onCerrar, onHecho }: { onCerrar: () => void; onHecho: (m: string) => void }) {
  const { pendiente, error, setError, guardar } = useEnviar(onHecho);
  const [contenido, setContenido] = useState<string | null>(null);
  const [nombre, setNombre] = useState("");
  const [motivo, setMotivo] = useState("");
  const erroresArchivo = erroresDe(error, "archivo");
  return (
    <Dialogo titulo="Importar concesiones" onCerrar={onCerrar} ocupado={pendiente} ancho="ancho">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (contenido === null) {
            setError({ ok: false, codigo: "validacion", mensaje: "Falta el archivo", errores: [{ ruta: "archivo", mensaje: "Elegí el archivo CSV" }] });
            return;
          }
          guardar({ accion: "importar", contenido, motivo });
        }}
      >
        <div className="space-y-2 text-sm text-texto">
          <p>
            Un CSV (se exporta desde Excel como «CSV delimitado por comas» o «por punto y coma») con un encabezado y una fila por concesión, hasta{" "}
            {MAXIMO_FILAS_CSV.toLocaleString("es-AR")} filas:
          </p>
          <pre className="overflow-x-auto rounded-control border border-borde bg-fondo px-3 py-2 font-mono text-xs">
            {ENCABEZADO_CSV}
            {"\n"}900101;3-01-02-25-1;I;25;1;15/02/2027
          </pre>
          <p className="text-texto-secundario">
            La nomenclatura y el número pueden quedar vacíos. La sección va en romanos (I a XL) y la fecha como 15/02/2027 o 2027-02-15. Si el padrón
            ya está cargado, se actualiza; si no, se agrega. Si alguna fila tiene un error no se carga nada, y te decimos en qué línea.
          </p>
        </div>
        <Campo ruta="archivo" etiqueta="Archivo CSV" obligatorio errores={erroresArchivo}>
          <input
            {...atributosCampo("archivo", erroresArchivo)}
            type="file"
            accept=".csv,text/csv,text/plain"
            data-autofocus
            onChange={async (e) => {
              const archivo = e.target.files?.[0];
              setError(null);
              if (!archivo) {
                setContenido(null);
                setNombre("");
                return;
              }
              const texto = await leerArchivo(archivo);
              if (texto.length > MAXIMO_CSV_CARACTERES) {
                setContenido(null);
                setError({ ok: false, codigo: "validacion", mensaje: "El archivo es muy grande", errores: [{ ruta: "archivo", mensaje: "El archivo es muy grande: partilo en varios" }] });
                return;
              }
              setContenido(texto);
              setNombre(archivo.name);
            }}
            className={CLASE_CONTROL}
          />
        </Campo>
        {nombre && !error ? <p className="text-sm text-texto-secundario">Listo para cargar: {nombre}</p> : null}
        <Campo ruta="motivo" etiqueta="Motivo (opcional)" ayuda="Queda en la auditoría con cada fila cargada">
          <input {...atributosCampo("motivo", undefined, "campo-motivo-ayuda")} type="text" maxLength={300} value={motivo} onChange={(e) => setMotivo(e.target.value)} className={CLASE_CONTROL} />
        </Campo>
        {error && error.errores.every((x) => x.ruta === "archivo") ? (
          <MensajeErrorCsv mensaje={error.mensaje} />
        ) : error ? (
          <AvisoError error={error} recargar={RUTA} yaMostradas={["archivo"]} />
        ) : null}
        <div className="flex flex-wrap justify-end gap-2 border-t border-borde pt-3">
          <button type="button" onClick={onCerrar} disabled={pendiente} className={CLASE_BOTON_SECUNDARIO}>
            Cancelar
          </button>
          <button type="submit" disabled={pendiente} className={CLASE_BOTON_PRIMARIO}>
            {pendiente ? "Cargando…" : "Cargar el archivo"}
          </button>
        </div>
      </form>
    </Dialogo>
  );
}

function MensajeErrorCsv({ mensaje }: { mensaje: string }) {
  return <MensajeError ruta="archivo-resumen" errores={[mensaje]} />;
}
