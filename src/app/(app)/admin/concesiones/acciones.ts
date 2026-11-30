"use server";

import { refresh } from "next/cache";
import { exigirUsuario } from "@/lib/auth/sesion";
import { concesiones } from "@/lib/dominio/concesiones/servidor";
import type { ResultadoAdmin } from "@/lib/presentacion/acciones-admin";
import { procesarConcesiones, type EntradaConcesionesAdmin } from "@/lib/presentacion/acciones-concesiones";

/**
 * La Server Action de /admin/concesiones (30/11/2026). Vuelve a pedir el
 * usuario de la sesión (la página no es la barrera) y delega en
 * src/lib/presentacion/acciones-concesiones.ts; el dominio controla el permiso
 * `editar_concesiones` y los datos. Si sale bien, `refresh()` trae la página
 * al día en la misma respuesta.
 */
export async function accionConcesiones(datos: EntradaConcesionesAdmin): Promise<ResultadoAdmin> {
  const usuario = await exigirUsuario();
  const r = await procesarConcesiones(concesiones, usuario, datos);
  if (r.ok) refresh();
  return r;
}
