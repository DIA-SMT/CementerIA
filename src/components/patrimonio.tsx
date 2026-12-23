import Link from "next/link";
import { ArrowLeft, ArrowRight, Landmark, MapPin, UserRound } from "lucide-react";
import { BOTON_SECUNDARIO, DatosCementerio, Foto, Parrafos, PieFoto, TARJETA, TITULO_TARJETA } from "@/components/landing";
import { FOCO_PUBLICO as FOCO } from "@/components/publico";
import type { CementerioPublico, FichaPatrimonioPublica } from "@/lib/dominio/sitio";
import { rutaCementerio, rutaFicha, SECCIONES_CEMENTERIO, type SeccionCementerio } from "@/lib/presentacion/sitio-publico";

/**
 * La página de un cementerio (23/12/2026; docs/diseno.md, "La página de un
 * cementerio"): sus datos y, si las hay, sus fichas de patrimonio
 * arquitectónico, sus personalidades y la galería; y la página de cada ficha.
 * Server Components, sin JavaScript: las secciones son enlaces (`?seccion=`),
 * así cada una se puede compartir. Solo lo cargado: una sección sin fichas no
 * aparece, y una ficha sin foto lleva su ícono (nunca una ilustrativa, que
 * pasaría por el monumento).
 */

/** Las secciones que tiene un cementerio: sus datos, siempre; las demás, con alguna ficha. */
export function seccionesDe(fichas: readonly FichaPatrimonioPublica[]): SeccionCementerio[] {
  return SECCIONES_CEMENTERIO.filter((s) => s.categoria === null || fichas.some((f) => f.categoria === s.categoria));
}

/** La foto de la ficha, o su ícono en el mismo lugar. */
function Portada({ ficha, className }: { ficha: FichaPatrimonioPublica; className: string }) {
  if (ficha.foto) return <Foto foto={ficha.foto} className={`${className} object-cover`} />;
  const Icono = ficha.categoria === "personalidad" ? UserRound : Landmark;
  return (
    <span aria-hidden="true" className={`grid place-items-center bg-pub-chip text-pub-enlace ${className}`}>
      <Icono className="h-10 w-10" />
    </span>
  );
}

function NavegacionSecciones({ cementerio, secciones, actual }: { cementerio: CementerioPublico; secciones: readonly SeccionCementerio[]; actual: SeccionCementerio }) {
  return (
    <nav aria-label={`Secciones de ${cementerio.nombre}`} className="mb-8">
      <ul className="flex flex-wrap gap-2">
        {secciones.map((s) => (
          <li key={s.id}>
            <Link
              href={rutaCementerio(cementerio.codigo, s.id)}
              scroll={false}
              aria-current={s.id === actual.id ? "page" : undefined}
              className={`inline-flex min-h-11 items-center rounded-full border px-4 text-sm font-semibold transition-colors duration-150 ${FOCO} ${
                s.id === actual.id
                  ? "border-primario bg-primario text-white"
                  : "border-pub-borde-control bg-pub-superficie text-pub-titulo hover:border-pub-enlace hover:bg-pub-chip"
              }`}
            >
              {s.etiqueta}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Una ficha en su sección: toda la tarjeta es el enlace a su página. */
function TarjetaFicha({ cementerio, ficha }: { cementerio: CementerioPublico; ficha: FichaPatrimonioPublica }) {
  return (
    <li>
      <Link
        href={rutaFicha(cementerio.codigo, ficha)}
        className={`tarjeta-enlace group flex h-full flex-col overflow-hidden shadow-pub hover:border-pub-enlace ${TARJETA} ${FOCO}`}
      >
        <Portada ficha={ficha} className="aspect-[4/3] w-full" />
        <span className="flex flex-1 items-start justify-between gap-3 p-5">
          <span className="min-w-0 [overflow-wrap:anywhere]">
            <span className={`block leading-tight ${TITULO_TARJETA}`}>{ficha.nombre}</span>
            {ficha.detalle ? <span className="mt-1 block text-[0.875rem] text-pub-texto-secundario">{ficha.detalle}</span> : null}
          </span>
          <ArrowRight className="flecha mt-1 h-4 w-4 shrink-0 text-pub-enlace" aria-hidden="true" />
        </span>
      </Link>
    </li>
  );
}

export function ContenidoCementerio({
  cementerio,
  fichas,
  seccion,
}: {
  cementerio: CementerioPublico;
  fichas: readonly FichaPatrimonioPublica[];
  seccion: SeccionCementerio;
}) {
  const secciones = seccionesDe(fichas);
  return (
    <>
      {secciones.length > 1 ? <NavegacionSecciones cementerio={cementerio} secciones={secciones} actual={seccion} /> : null}
      <section aria-labelledby="titulo-seccion-cementerio">
        <h2 id="titulo-seccion-cementerio" className="mb-5 text-[1.5rem] font-extrabold tracking-tight text-pub-titulo">
          {seccion.etiqueta}
        </h2>
        {seccion.categoria === null ? (
          <DatosCementerio c={cementerio} />
        ) : (
          <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {fichas
              .filter((f) => f.categoria === seccion.categoria)
              .map((f) => (
                <TarjetaFicha key={f.id} cementerio={cementerio} ficha={f} />
              ))}
          </ul>
        )}
      </section>
    </>
  );
}

/** La página de una ficha: la foto entera (sin recortar), dónde está y su historia. */
export function ContenidoFicha({ cementerio, ficha }: { cementerio: CementerioPublico; ficha: FichaPatrimonioPublica }) {
  const seccion = SECCIONES_CEMENTERIO.find((s) => s.categoria === ficha.categoria) ?? SECCIONES_CEMENTERIO[0];
  // Una imagen de la galería suele venir sin texto: la foto ocupa todo el ancho.
  const conTexto = Boolean(ficha.ubicacion || ficha.texto);
  return (
    <article aria-label={ficha.nombre}>
      <div className={ficha.foto && conTexto ? "grid items-start gap-8 lg:grid-cols-2 lg:gap-12" : ""}>
        {ficha.foto ? (
          <div className="space-y-2">
            {/* Alto y ancho automáticos: una foto vertical queda más angosta, sin franjas y con sus esquinas. */}
            <Foto
              foto={ficha.foto}
              sizes={conTexto ? "(min-width: 1160px) 560px, (min-width: 1024px) 50vw, 100vw" : "(min-width: 1160px) 1104px, 100vw"}
              className="h-auto max-h-[80svh] w-auto max-w-full rounded-pub-tarjeta"
            />
            <PieFoto foto={ficha.foto} marcarIlustrativa={false} />
          </div>
        ) : null}
        {conTexto ? (
          <div className="max-w-[68ch] space-y-4">
            {ficha.ubicacion ? (
              <p className="flex items-start gap-2 font-semibold text-pub-titulo">
                <MapPin className="mt-0.5 h-5 w-5 shrink-0 text-pub-enlace" aria-hidden="true" />
                <span className="min-w-0 [overflow-wrap:anywhere]">
                  <span className="sr-only">Dónde está: </span>
                  {ficha.ubicacion}
                </span>
              </p>
            ) : null}
            <Parrafos texto={ficha.texto} className="text-[1.0625rem] leading-relaxed text-pub-texto [overflow-wrap:anywhere]" />
          </div>
        ) : null}
      </div>
      <p className="mt-8">
        <Link href={rutaCementerio(cementerio.codigo, seccion.id)} className={BOTON_SECUNDARIO}>
          <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          {seccion.etiqueta}
          <span className="sr-only"> de {cementerio.nombre}</span>
        </Link>
      </p>
    </article>
  );
}
