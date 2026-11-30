import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";
import { CLASE_BOTON_SECUNDARIO, CLASE_CONTROL, CLASE_ENLACE } from "@/components/formulario";
import { exigirPantalla } from "@/lib/auth/sesion";
import { concesiones } from "@/lib/dominio/concesiones/servidor";
import { RUTA_CONCESIONES } from "@/lib/dominio/navegacion";
import { entorno } from "@/lib/entorno";
import { SIMULADOR_RENOVACION } from "@/lib/presentacion/simulador-renovacion";
import { PantallaConcesiones } from "./concesiones";

export const metadata: Metadata = { title: "Concesiones" };

function uno(v: string | string[] | undefined): string {
  return (Array.isArray(v) ? v[0] : v)?.slice(0, 60) ?? "";
}

/**
 * `/admin/concesiones` (30/11/2026; migración *_concesiones): el registro que
 * consulta el simulador de la renovación (SIMULADOR_RENOVACION=base) para
 * buscar por padrón o nomenclatura, hasta que esté el enlace de la DIM. Padrón,
 * nomenclatura, ubicación y último vencimiento de cada sepultura del Jardín,
 * de a una o con un CSV. Para la Dirección y el admin (permiso
 * `editar_concesiones`); cada cambio queda en auditoria.cambios. El filtro y
 * la página viven en la URL (`?q=`, `?bajas=1`, `?pagina=`).
 */
export default async function PaginaConcesiones(props: PageProps<"/admin/concesiones">) {
  const usuario = await exigirPantalla("concesiones");
  const sp = await props.searchParams;
  const q = uno(sp.q).trim();
  const bajas = uno(sp.bajas) === "1";
  const pagina = Number.parseInt(uno(sp.pagina), 10) || 1;
  const listado = await concesiones.listar(usuario, { q, bajas, pagina });
  const simulador = entorno().simuladorRenovacion;

  const enlacePagina = (p: number) => {
    const u = new URLSearchParams();
    if (q) u.set("q", q);
    if (bajas) u.set("bajas", "1");
    if (p > 1) u.set("pagina", String(p));
    const s = u.toString();
    return s ? `${RUTA_CONCESIONES}?${s}` : RUTA_CONCESIONES;
  };

  return (
    <section aria-labelledby="titulo-concesiones" className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 id="titulo-concesiones" className="text-2xl font-bold tracking-tight text-institucional">
            Concesiones
          </h1>
          <p className="mt-1 max-w-3xl text-sm text-texto-secundario">
            Las sepulturas del Cementerio Jardín que el vecino puede buscar en el simulador de la renovación, por padrón o por nomenclatura: su ubicación
            y el último vencimiento. Sin datos del titular. Hay {listado.activas === 1 ? "1 activa" : `${listado.activas} activas`}. Cada cambio queda
            en la auditoría.
          </p>
          {simulador?.busqueda !== "base" ? (
            <p className="mt-1 max-w-3xl text-sm text-texto-secundario">
              El simulador todavía no busca acá: falta configurar <code>SIMULADOR_RENOVACION=base</code> en el servidor.
            </p>
          ) : null}
        </div>
        {simulador ? (
          <a href={SIMULADOR_RENOVACION.ruta} target="_blank" rel="noopener" className={CLASE_BOTON_SECUNDARIO}>
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            Ver el simulador<span className="sr-only"> (se abre en otra pestaña)</span>
          </a>
        ) : null}
      </div>

      <form method="get" action={RUTA_CONCESIONES} role="search" className="flex flex-wrap items-end gap-3">
        <div>
          <label htmlFor="filtro-q" className="mb-1 block text-sm font-medium text-texto">
            Buscar
          </label>
          <input id="filtro-q" name="q" type="search" defaultValue={q} maxLength={60} placeholder="Padrón, nomenclatura o sección" className={`${CLASE_CONTROL} w-72 max-w-full`} />
        </div>
        <label className="inline-flex min-h-10 items-center gap-2 text-sm text-texto">
          <input type="checkbox" name="bajas" value="1" defaultChecked={bajas} className="h-4 w-4" />
          Ver las dadas de baja
        </label>
        <button type="submit" className={CLASE_BOTON_SECUNDARIO}>
          Buscar
        </button>
        {q || bajas ? (
          <Link href={RUTA_CONCESIONES} className={`${CLASE_ENLACE} self-center text-sm`}>
            Limpiar
          </Link>
        ) : null}
      </form>

      <PantallaConcesiones filas={listado.filas} bajas={bajas} total={listado.total} />

      {listado.paginas > 1 ? (
        <nav aria-label="Páginas" className="flex flex-wrap items-center gap-3 text-sm">
          {listado.pagina > 1 ? (
            <Link href={enlacePagina(listado.pagina - 1)} className={CLASE_ENLACE}>
              Anterior
            </Link>
          ) : null}
          <span className="text-texto-secundario">
            Página {listado.pagina} de {listado.paginas}
          </span>
          {listado.pagina < listado.paginas ? (
            <Link href={enlacePagina(listado.pagina + 1)} className={CLASE_ENLACE}>
              Siguiente
            </Link>
          ) : null}
        </nav>
      ) : null}
    </section>
  );
}
