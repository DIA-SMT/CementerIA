import { envioDelMismoSitio } from "@/lib/auth/red";
import { dircemConfigurado, llamarDia, visitanteDe } from "@/lib/dircem/conexion";
import { limpiarFicha, llamadaFicha, problema, refValida, respuestaDeSobre } from "@/lib/dircem/contrato";

/**
 * POST /api/dircem/ficha (03/12/2026; docs/dircem.md): el detalle de un
 * monumento a partir de la `ref` opaca de la búsqueda. Por POST, para que la
 * referencia no quede en URLs ni en los logs de nginx; vence a los 15 minutos
 * (404). Abierta como /api/dircem/buscar.
 */

export async function POST(request: Request): Promise<Response> {
  if (!dircemConfigurado()) return new Response(null, { status: 404 });
  if (!envioDelMismoSitio(request.headers)) return problema(403, "origen_no_permitido");
  let ref: unknown;
  try {
    ref = ((await request.json()) as { ref?: unknown } | null)?.ref;
  } catch {
    return problema(400, "entrada_invalida");
  }
  if (!refValida(ref)) return problema(400, "entrada_invalida");
  try {
    return respuestaDeSobre(await llamarDia(llamadaFicha(visitanteDe(request.headers), ref)), limpiarFicha);
  } catch {
    return problema(503, "servicio_no_disponible");
  }
}
