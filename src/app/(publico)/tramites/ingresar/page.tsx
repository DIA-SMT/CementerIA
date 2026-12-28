import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { connection } from "next/server";
import { CircleAlert } from "lucide-react";
import { BotonCiudadanoDigital } from "@/components/ingreso-vecino";
import { PaginaInterna } from "@/components/publico";
import { TARJETA_SIMULADOR } from "@/components/simulador-renovacion";
import { destinoVecino, reintentoLimpia, textoDeErrorVecino } from "@/lib/auth/ingreso-vecino";
import { vecinoActual } from "@/lib/auth/vecino";
import { entorno } from "@/lib/entorno";

const ENCABEZADO = {
  etiqueta: "Ingresar",
  titulo: "Ingresá con Ciudadano Digital",
  bajada: "Con tu cuenta de Ciudadano Digital (CIDITuc), la de los trámites de la Municipalidad.",
};

export const metadata: Metadata = { title: ENCABEZADO.titulo, description: ENCABEZADO.bajada };

/**
 * `/tramites/ingresar` (23/12/2026): el ingreso de vecinos. Acá vuelve también
 * el ingreso que falló, con `?error=<código>`. Va dentro de /tramites, que el
 * proxy ya deja afuera. El personal ingresa por /login.
 */
export default async function PaginaIngresoVecino(props: PageProps<"/tramites/ingresar">) {
  await connection();
  const parametros = await props.searchParams;
  const volver = destinoVecino(typeof parametros.volver === "string" ? parametros.volver : null);
  if (await vecinoActual()) redirect(volver);

  const habilitado = entorno().ciditucVecinos !== null;
  const error = textoDeErrorVecino(parametros.error) ?? (habilitado ? null : textoDeErrorVecino("sin_configurar"));

  return (
    <PaginaInterna ruta="/tramites" subpagina={ENCABEZADO}>
      <div className={`mx-auto max-w-xl space-y-5 p-5 shadow-pub sm:p-6 ${TARJETA_SIMULADOR}`}>
        {error ? (
          <p role="alert" className="flex items-start gap-2 rounded-xl border border-pub-error-borde bg-pub-error-fondo p-3 text-sm text-pub-error">
            <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {error}
          </p>
        ) : null}
        {habilitado ? (
          <>
            <p className="text-[0.9375rem] text-pub-texto-secundario">
              Te llevamos a la pantalla de ingreso de la Municipalidad y volvés acá. Nunca vemos tu contraseña. Si no tenés
              cuenta, la podés crear ahí.
            </p>
            <BotonCiudadanoDigital volver={volver} limpiar={reintentoLimpia(parametros.error)} />
          </>
        ) : null}
      </div>
    </PaginaInterna>
  );
}
