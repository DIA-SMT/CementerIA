import { LogIn, LogOut, UserRound } from "lucide-react";
import { BOTON_SIMULADOR, ENLACE_SIMULADOR, TARJETA_SIMULADOR } from "@/components/simulador-renovacion";
import { rutaInicioCidituc } from "@/lib/auth/ingreso-vecino";

/**
 * El ingreso de vecinos con Ciudadano Digital (23/12/2026). Un <a> y no un
 * <Link>: precargar /auth/cidituc/inicio emitiría un `state` que pisaría el del
 * intento en curso.
 */
export function BotonCiudadanoDigital({ volver, limpiar = false }: { volver: string; limpiar?: boolean }) {
  return (
    <a href={rutaInicioCidituc(volver, limpiar)} className={BOTON_SIMULADOR}>
      <LogIn className="h-4 w-4" aria-hidden="true" />
      Ingresar con Ciudadano Digital
    </a>
  );
}

/** Lo que se ve en lugar de la búsqueda mientras el vecino no ingresó. */
export function PedirIngreso({ volver }: { volver: string }) {
  return (
    <section aria-labelledby="titulo-ingreso-vecino" className={`space-y-4 p-5 shadow-pub sm:p-6 ${TARJETA_SIMULADOR}`}>
      <h2 id="titulo-ingreso-vecino" className="text-[1.1875rem] font-bold text-pub-titulo">
        Ingresá para buscar tu sepultura
      </h2>
      <p className="text-[0.9375rem] text-pub-texto-secundario">
        Usá tu cuenta de Ciudadano Digital (CIDITuc), la de los trámites de la Municipalidad. Te llevamos a su pantalla de
        ingreso y volvés acá. Si no tenés cuenta, la podés crear ahí.
      </p>
      <BotonCiudadanoDigital volver={volver} />
    </section>
  );
}

/** Quién ingresó, y Salir (cierra también Ciudadano Digital en este navegador). */
export function VecinoIngresado({ nombre }: { nombre: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-pub-borde bg-pub-chip px-4 py-2 text-[0.9375rem] text-pub-texto">
      <p className="flex min-w-0 items-center gap-2">
        <UserRound className="h-4 w-4 shrink-0 text-pub-enlace" aria-hidden="true" />
        <span className="min-w-0 break-words">
          {nombre ? (
            <>
              Ingresaste como <strong className="text-pub-titulo">{nombre}</strong>
            </>
          ) : (
            "Ingresaste con Ciudadano Digital"
          )}
        </span>
      </p>
      <form action="/auth/cidituc/salir" method="post">
        <button type="submit" className={`inline-flex min-h-11 cursor-pointer items-center gap-1.5 ${ENLACE_SIMULADOR}`}>
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Salir
        </button>
      </form>
    </div>
  );
}
