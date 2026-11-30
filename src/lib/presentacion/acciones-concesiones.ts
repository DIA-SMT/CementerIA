import { z } from "zod";
import type { ServicioConcesiones } from "@/lib/dominio/concesiones";
import type { UsuarioPermisos } from "@/lib/dominio/permisos";
import { leerEntrada, vacioANull } from "./acciones";
import type { ResultadoAdmin } from "./acciones-admin";
import { estadoDeError } from "./errores";

/**
 * La lógica de la Server Action de /admin/concesiones (30/11/2026), sin Next,
 * como ./acciones-sitio.ts: vuelve a validar la forma de la entrada, llama al
 * dominio (que controla el permiso `editar_concesiones` y los datos) y traduce
 * sus errores a un estado serializable. Los tests de integración la llaman con
 * el servicio de la base de prueba (tests/integracion/concesiones.test.ts).
 */

/** Unos 5000 renglones de un CSV entran holgados, y queda debajo del 1 MB que acepta una Server Action. */
export const MAXIMO_CSV_CARACTERES = 800_000;
/** Cuántos errores del CSV se muestran (los demás, contados). */
export const ERRORES_CSV_MOSTRADOS = 30;

const Motivo = z.string().max(2000).nullish();

const EntradaConcesiones = z.discriminatedUnion("accion", [
  z.object({ accion: z.literal("guardar"), datos: z.record(z.string(), z.unknown()), motivo: Motivo }),
  z.object({ accion: z.literal("baja"), id: z.int().positive(), motivo: Motivo }),
  z.object({ accion: z.literal("importar"), contenido: z.string().max(MAXIMO_CSV_CARACTERES, "El archivo es muy grande: partilo en varios"), motivo: Motivo }),
]);
export type EntradaConcesionesAdmin = z.input<typeof EntradaConcesiones>;

const SIN_CAMBIOS = "No había cambios para guardar.";

function plural(n: number, uno: string, varios: string): string {
  return `${n} ${n === 1 ? uno : varios}`;
}

export async function procesarConcesiones(servicio: ServicioConcesiones, usuario: UsuarioPermisos, valor: unknown): Promise<ResultadoAdmin> {
  try {
    const d = leerEntrada(EntradaConcesiones, valor);
    const motivo = vacioANull(d.motivo);
    switch (d.accion) {
      case "guardar": {
        const r = await servicio.guardar(usuario, d.datos, motivo);
        return { ok: true, repetido: r.repetido, mensaje: r.repetido ? SIN_CAMBIOS : r.creada ? "Concesión cargada: ya se puede buscar en el simulador." : "Concesión guardada." };
      }
      case "baja": {
        const r = await servicio.baja(usuario, d.id, motivo);
        return { ok: true, repetido: r.repetido, mensaje: r.repetido ? "Esa concesión ya estaba dada de baja." : "Concesión dada de baja: ya no aparece en el simulador." };
      }
      case "importar": {
        const r = await servicio.importar(usuario, d.contenido, motivo);
        if (!r.ok) {
          const mostrados = r.errores.slice(0, ERRORES_CSV_MOSTRADOS);
          const resto = r.errores.length - mostrados.length;
          return {
            ok: false,
            codigo: "validacion",
            mensaje: `El archivo tiene ${plural(r.errores.length, "error", "errores")}: no se cargó ninguna fila. Corregilo y volvé a subirlo.`,
            errores: [
              ...mostrados.map((e) => ({ ruta: "archivo", mensaje: `Línea ${e.linea}: ${e.mensaje}` })),
              ...(resto > 0 ? [{ ruta: "archivo", mensaje: `Y ${plural(resto, "error más", "errores más")}.` }] : []),
            ],
          };
        }
        const partes = [plural(r.creadas, "nueva", "nuevas"), plural(r.actualizadas, "actualizada", "actualizadas"), plural(r.iguales, "sin cambios", "sin cambios")];
        return { ok: true, repetido: r.creadas + r.actualizadas === 0, mensaje: `Archivo cargado: ${partes.join(", ")}.` };
      }
    }
  } catch (e) {
    return estadoDeError(e);
  }
}
