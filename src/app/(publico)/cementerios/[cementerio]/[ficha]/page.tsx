import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContenidoFicha } from "@/components/patrimonio";
import { PaginaInterna, SinDatosAhora } from "@/components/publico";
import { idDeFicha, PAGINAS_PUBLICAS, rutaCementerio } from "@/lib/presentacion/sitio-publico";
import { paginaDeCementerio } from "../../../datos";

/**
 * `/cementerios/<cementerio>/<id>-<nombre>` (23/12/2026): una ficha de
 * patrimonio con su dirección propia, que no cambia aunque se corrija el
 * nombre (manda el número): se puede compartir o poner en un código QR junto
 * al monumento. Una ficha que no existe, que no se muestra o que es de otro
 * cementerio es 404.
 */
async function leer(params: Promise<{ cementerio: string; ficha: string }>) {
  const { cementerio, ficha } = await params;
  const datos = await paginaDeCementerio(cementerio);
  if (datos.estado !== "ok") return datos;
  const id = idDeFicha(ficha);
  const encontrada = datos.fichas.find((f) => f.id === id);
  return encontrada ? { estado: "ok" as const, cementerio: datos.cementerio, ficha: encontrada } : { estado: "no_existe" as const };
}

export async function generateMetadata(props: PageProps<"/cementerios/[cementerio]/[ficha]">): Promise<Metadata> {
  const datos = await leer(props.params);
  return datos.estado === "ok"
    ? { title: `${datos.ficha.nombre} · ${datos.cementerio.nombre}`, description: datos.ficha.detalle ?? undefined }
    : { title: PAGINAS_PUBLICAS["/cementerios"].titulo };
}

export default async function PaginaFicha(props: PageProps<"/cementerios/[cementerio]/[ficha]">) {
  const datos = await leer(props.params);
  if (datos.estado === "no_existe") notFound();
  if (datos.estado === "sin_datos") return <SinDatosAhora ruta="/cementerios" />;
  const { cementerio, ficha } = datos;
  return (
    <PaginaInterna
      ruta="/cementerios"
      subpagina={{
        etiqueta: ficha.nombre,
        titulo: ficha.nombre,
        bajada: ficha.detalle ?? cementerio.nombre,
        superior: { ruta: rutaCementerio(cementerio.codigo), etiqueta: cementerio.nombre },
      }}
    >
      <ContenidoFicha cementerio={cementerio} ficha={ficha} />
    </PaginaInterna>
  );
}
