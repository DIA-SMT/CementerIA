import { connection } from "next/server";
import { dircemConfigurado, llamarDia } from "@/lib/dircem/conexion";
import { limpiarEstado, llamadaEstado, problema } from "@/lib/dircem/contrato";

/**
 * GET /api/dircem/estado (03/12/2026; docs/dircem.md): la frescura de los
 * datos de Dircem, para el pie «Datos al …», y la prueba de la conexión de
 * producción (una sola vez: varios intentos con una contraseña mal cargada
 * bloquean el acceso un rato). `{ estado: "ok" | "degradado", datos_al,
 * contrato }`. Sin límites ni auditoría en la base; sin caché.
 */

export async function GET(): Promise<Response> {
  // Siempre en el momento: nada de prerenderizar ni de guardar en caché.
  await connection();
  if (!dircemConfigurado()) return new Response(null, { status: 404 });
  try {
    return Response.json(limpiarEstado(await llamarDia(llamadaEstado())), { headers: { "Cache-Control": "no-store" } });
  } catch {
    return problema(503, "servicio_no_disponible");
  }
}
