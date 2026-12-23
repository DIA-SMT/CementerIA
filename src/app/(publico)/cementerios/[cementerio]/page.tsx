import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContenidoCementerio, seccionesDe } from "@/components/patrimonio";
import { PaginaInterna, SinDatosAhora } from "@/components/publico";
import { PAGINAS_PUBLICAS, type SeccionCementerio } from "@/lib/presentacion/sitio-publico";
import { paginaDeCementerio } from "../../datos";

/**
 * `/cementerios/<cementerio>` (23/12/2026; docs/api-dominio.md, sección 25.8):
 * todo lo de un cementerio en una página, por secciones (`?seccion=`): sus
 * datos, el patrimonio arquitectónico, las personalidades y la galería. La
 * abre su tarjeta de /cementerios cuando tiene alguna ficha cargada. Una
 * sección que no existe o quedó sin fichas muestra la primera; un cementerio
 * que no existe o no se muestra es 404.
 */
const LISTA = new Intl.ListFormat("es-AR", { type: "conjunction" });

/** "Dónde está, sus horarios, patrimonio arquitectónico y galería.": solo lo que la página tiene. */
function bajadaDe(secciones: readonly SeccionCementerio[]): string {
  return `${LISTA.format(["Dónde está", "sus horarios", ...secciones.filter((s) => s.categoria !== null).map((s) => s.etiqueta.toLowerCase())])}.`;
}

export async function generateMetadata(props: PageProps<"/cementerios/[cementerio]">): Promise<Metadata> {
  const datos = await paginaDeCementerio((await props.params).cementerio);
  return datos.estado === "ok"
    ? { title: datos.cementerio.nombre, description: datos.cementerio.descripcion ?? PAGINAS_PUBLICAS["/cementerios"].bajada }
    : { title: PAGINAS_PUBLICAS["/cementerios"].titulo };
}

export default async function PaginaCementerio(props: PageProps<"/cementerios/[cementerio]">) {
  const datos = await paginaDeCementerio((await props.params).cementerio);
  if (datos.estado === "no_existe") notFound();
  if (datos.estado === "sin_datos") return <SinDatosAhora ruta="/cementerios" />;

  const { cementerio, fichas } = datos;
  const { seccion: pedida } = await props.searchParams;
  const secciones = seccionesDe(fichas);
  return (
    <PaginaInterna
      ruta="/cementerios"
      subpagina={{
        etiqueta: cementerio.nombre,
        titulo: cementerio.nombre,
        bajada: bajadaDe(secciones),
      }}
    >
      <ContenidoCementerio cementerio={cementerio} fichas={fichas} seccion={secciones.find((s) => s.id === pedida) ?? secciones[0]} />
    </PaginaInterna>
  );
}
