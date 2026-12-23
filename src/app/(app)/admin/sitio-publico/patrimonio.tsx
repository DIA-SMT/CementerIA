"use client";

import { useState } from "react";
import { ExternalLink, Pencil, Plus } from "lucide-react";
import { AvisoError } from "@/components/aviso-error";
import { Dialogo } from "@/components/dialogo";
import { atributosCampo, Campo, CLASE_BOTON_COMPACTO, CLASE_BOTON_PRIMARIO, CLASE_CONTROL } from "@/components/formulario";
import type { FilaPatrimonio } from "@/lib/dominio/sitio";
import { CATEGORIAS_PATRIMONIO, LARGOS, type CategoriaPatrimonio } from "@/lib/dominio/sitio/validacion";
import { rutaFicha } from "@/lib/presentacion/sitio-publico";
import { AvisoHecho, erroresDe } from "../piezas";
import { CampoMotivo, Casilla, Estado, PieDialogo, recortar, Texto, useGuardar, type OpcionesFoto } from "./pestanas";

/**
 * La pestaña Patrimonio de /admin/sitio-publico (23/12/2026;
 * docs/api-dominio.md, sección 25.8): las fichas de la página de cada
 * cementerio, en tres categorías (monumentos, personalidades y galería). Las
 * fotos se suben en la pestaña Fotos y se eligen acá; las ilustrativas no se
 * ofrecen, porque pasarían por un monumento de verdad. Una ficha no se borra:
 * se deja de mostrar.
 */

const RUTA = "/admin/sitio-publico?pestana=patrimonio";

/** Cada categoría, con la sección de la página donde se ve y cómo se piden sus datos. */
const CATEGORIAS: Record<CategoriaPatrimonio, { titulo: string; una: string; nombre: string; detalle: string; ayudaDetalle: string; texto: string }> = {
  monumento: {
    titulo: "Patrimonio arquitectónico",
    una: "Monumento, mausoleo o escultura",
    nombre: "Nombre",
    detalle: "Autor, año y estilo",
    ayudaDetalle: "En una línea, lo que se sepa.",
    texto: "Historia y descripción",
  },
  personalidad: {
    titulo: "Personalidades",
    una: "Personalidad",
    nombre: "Nombre y apellido",
    detalle: "Quién fue y sus fechas",
    ayudaDetalle: "En una línea: a qué se dedicó, y los años de nacimiento y muerte.",
    texto: "Biografía",
  },
  galeria: {
    titulo: "Galería",
    una: "Imagen de la galería",
    nombre: "Título de la imagen",
    detalle: "Detalle",
    ayudaDetalle: "En una línea: qué se ve, el autor o el año.",
    texto: "Descripción",
  },
};

export function PestanaPatrimonio({
  filas,
  cementerios,
  fotos,
}: {
  filas: readonly FilaPatrimonio[];
  cementerios: ReadonlyArray<{ id: number; codigo: string; nombre: string }>;
  fotos: OpcionesFoto["subidas"];
}) {
  const [editando, setEditando] = useState<FilaPatrimonio | "nueva" | null>(null);
  const [hecho, setHecho] = useState<string | null>(null);
  const codigos = new Map(cementerios.map((c) => [c.id, c.codigo]));
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="max-w-3xl text-sm text-texto-secundario">
          Los monumentos, las personalidades y la galería de cada cementerio. Con la primera ficha que se muestra, la tarjeta del cementerio abre su propia
          página, con una sección por cada categoría que tenga algo. Cada ficha tiene su dirección, que no cambia: sirve para compartirla o para un código QR.
        </p>
        <button type="button" aria-haspopup="dialog" onClick={() => setEditando("nueva")} className={CLASE_BOTON_PRIMARIO}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          Nueva ficha
        </button>
      </div>
      <AvisoHecho mensaje={hecho} />
      {filas.length === 0 ? (
        <p className="tarjeta px-4 py-3 text-sm text-texto-secundario">Todavía no hay fichas cargadas.</p>
      ) : (
        <div className="tarjeta relative @container overflow-x-auto">
          <table className="tabla-datos tabla-apilable-amplia">
            <caption className="sr-only">Fichas de patrimonio de los cementerios</caption>
            <thead>
              <tr>
                <th scope="col" className="font-medium">Ficha</th>
                <th scope="col" className="font-medium">Cementerio</th>
                <th scope="col" className="font-medium">Sección</th>
                <th scope="col" className="font-medium">Orden</th>
                <th scope="col" className="font-medium">En la página</th>
                <th scope="col" className="font-medium"><span className="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              {filas.map((p) => (
                <tr key={p.id} className={p.activo ? "" : "text-texto-secundario"}>
                  <th scope="row" className="font-normal">
                    {p.nombre}
                    {p.detalle ? <span className="block text-xs text-texto-secundario">{p.detalle}</span> : null}
                  </th>
                  <td data-etiqueta="Cementerio">{p.cementerio}</td>
                  <td data-etiqueta="Sección">{CATEGORIAS[p.categoria].titulo}</td>
                  <td data-etiqueta="Orden">{p.orden}</td>
                  <td data-etiqueta="En la página"><Estado activo={p.activo} /></td>
                  <td>
                    <div className="flex flex-wrap gap-1.5">
                      <button type="button" aria-haspopup="dialog" onClick={() => setEditando(p)} className={CLASE_BOTON_COMPACTO}>
                        <Pencil className="h-4 w-4" aria-hidden="true" />
                        Modificar<span className="sr-only"> {p.nombre}</span>
                      </button>
                      {p.activo ? (
                        <a href={rutaFicha(codigos.get(p.cementerioId) ?? "", p)} target="_blank" rel="noopener" className={CLASE_BOTON_COMPACTO}>
                          <ExternalLink className="h-4 w-4" aria-hidden="true" />
                          Ver<span className="sr-only"> {p.nombre} en la página pública (se abre en otra pestaña)</span>
                        </a>
                      ) : null}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {editando ? (
        <DialogoFicha
          p={editando === "nueva" ? null : editando}
          cementerios={cementerios}
          fotos={fotos}
          onCerrar={() => setEditando(null)}
          onHecho={(m) => {
            setEditando(null);
            setHecho(m);
          }}
        />
      ) : null}
    </div>
  );
}

function DialogoFicha({
  p,
  cementerios,
  fotos,
  onCerrar,
  onHecho,
}: {
  p: FilaPatrimonio | null;
  cementerios: ReadonlyArray<{ id: number; nombre: string }>;
  fotos: OpcionesFoto["subidas"];
  onCerrar: () => void;
  onHecho: (m: string) => void;
}) {
  const { pendiente, error, guardar } = useGuardar(onHecho);
  const [cementerioId, setCementerioId] = useState(p?.cementerioId ?? cementerios[0]?.id ?? 0);
  const [categoria, setCategoria] = useState<CategoriaPatrimonio>(p?.categoria ?? "monumento");
  const [nombre, setNombre] = useState(p?.nombre ?? "");
  const [detalle, setDetalle] = useState(p?.detalle ?? "");
  const [texto, setTexto] = useState(p?.texto ?? "");
  const [ubicacion, setUbicacion] = useState(p?.ubicacion ?? "");
  const [fotoId, setFotoId] = useState(p?.fotoId ?? "");
  const [activo, setActivo] = useState(p?.activo ?? true);
  const [orden, setOrden] = useState(p?.orden ?? 0);
  const [motivo, setMotivo] = useState("");
  const c = CATEGORIAS[categoria];
  const foto = fotos.find((f) => f.id === fotoId);
  const erroresCementerio = erroresDe(error, "cementerioId");
  const erroresCategoria = erroresDe(error, "categoria");
  const erroresFoto = erroresDe(error, "foto");
  const erroresOrden = erroresDe(error, "orden");
  return (
    <Dialogo titulo={p ? `Modificar ${p.nombre}` : "Nueva ficha de patrimonio"} onCerrar={onCerrar} ocupado={pendiente} ancho="ancho">
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          guardar({ accion: "patrimonio", datos: { id: p?.id ?? null, cementerioId, categoria, nombre, detalle, texto, ubicacion, fotoId, activo, orden }, motivo });
        }}
      >
        <div className="grid gap-4 md:grid-cols-2">
          <Campo ruta="cementerioId" etiqueta="Cementerio" obligatorio errores={erroresCementerio}>
            <select {...atributosCampo("cementerioId", erroresCementerio)} value={cementerioId} onChange={(e) => setCementerioId(Number(e.target.value))} className={CLASE_CONTROL}>
              {cementerios.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.nombre}
                </option>
              ))}
            </select>
          </Campo>
          <Campo ruta="categoria" etiqueta="Qué es" obligatorio errores={erroresCategoria} ayuda={`Se ve en la sección «${c.titulo}».`}>
            <select {...atributosCampo("categoria", erroresCategoria, "campo-categoria-ayuda")} value={categoria} onChange={(e) => setCategoria(e.target.value as CategoriaPatrimonio)} className={CLASE_CONTROL}>
              {CATEGORIAS_PATRIMONIO.map((x) => (
                <option key={x} value={x}>
                  {CATEGORIAS[x].una}
                </option>
              ))}
            </select>
          </Campo>
        </div>
        <Texto ruta="nombre" etiqueta={c.nombre} valor={nombre} poner={setNombre} error={error} max={LARGOS.nombrePatrimonio} obligatorio autofoco />
        <Texto ruta="detalle" etiqueta={c.detalle} valor={detalle} poner={setDetalle} error={error} max={LARGOS.detallePatrimonio} ayuda={c.ayudaDetalle} />
        <Texto
          ruta="texto"
          etiqueta={c.texto}
          valor={texto}
          poner={setTexto}
          error={error}
          max={LARGOS.textoPatrimonio}
          filas={8}
          ayuda={`Los párrafos se separan con una línea en blanco.${categoria === "personalidad" ? " Sin datos de familiares vivos." : ""}`}
        />
        <Texto ruta="ubicacion" etiqueta="Dónde está" valor={ubicacion} poner={setUbicacion} error={error} max={LARGOS.ubicacionPatrimonio} ayuda="Dentro del cementerio, para encontrarlo en una visita." />
        <div className="grid gap-4 md:grid-cols-2 md:items-start">
          <div className="space-y-2">
            <Campo
              ruta="foto"
              etiqueta="Foto"
              obligatorio={categoria === "galeria"}
              errores={erroresFoto}
              ayuda={fotos.length > 0 ? "Se suben en la pestaña Fotos." : "Todavía no hay fotos: se suben en la pestaña Fotos y después se eligen acá."}
            >
              <select {...atributosCampo("foto", erroresFoto, "campo-foto-ayuda")} value={fotoId} onChange={(e) => setFotoId(e.target.value)} className={CLASE_CONTROL}>
                <option value="">Sin foto</option>
                {fotoId && !foto ? <option value={fotoId}>(una foto que ya no está disponible)</option> : null}
                {fotos.map((f) => (
                  <option key={f.id} value={f.id}>
                    {recortar(f.alt)}
                  </option>
                ))}
              </select>
            </Campo>
            {foto ? (
              // eslint-disable-next-line @next/next/no-img-element -- la versión chica, ya procesada.
              <img src={foto.src} alt="" width={320} height={180} className="aspect-video w-full max-w-xs rounded-control object-cover ring-1 ring-borde" />
            ) : null}
          </div>
          <Campo ruta="orden" etiqueta="Orden" errores={erroresOrden} ayuda="Dentro de su sección, el número más bajo va primero; con el mismo número, por nombre.">
            <input
              {...atributosCampo("orden", erroresOrden, "campo-orden-ayuda")}
              type="number"
              min={0}
              max={999}
              value={orden}
              onChange={(e) => setOrden(Math.trunc(Number(e.target.value) || 0))}
              className={`${CLASE_CONTROL} max-w-28`}
            />
          </Campo>
        </div>
        <Casilla ruta="activo" etiqueta="Mostrar en la página pública" marcado={activo} poner={setActivo} error={error} ayuda="Desmarcada, la ficha deja de verse (no se borra)." />
        <CampoMotivo valor={motivo} poner={setMotivo} />
        {error ? (
          <AvisoError error={error} recargar={RUTA} yaMostradas={["cementerioId", "categoria", "nombre", "detalle", "texto", "ubicacion", "foto", "activo", "orden"]} />
        ) : null}
        <PieDialogo pendiente={pendiente} onCerrar={onCerrar} texto={p ? "Guardar" : "Dar de alta"} />
      </form>
    </Dialogo>
  );
}
