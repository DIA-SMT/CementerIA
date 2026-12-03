import { envioDelMismoSitio } from "@/lib/auth/red";
import { dircemConfigurado, llamarDia, visitanteDe } from "@/lib/dircem/conexion";
import { limpiarBusqueda, llamadaBusqueda, problema, respuestaDeSobre, validarBusqueda } from "@/lib/dircem/contrato";

/**
 * POST /api/dircem/buscar (03/12/2026; docs/dircem.md): búsqueda por padrón,
 * ubicación o expediente en la base oficial de Dircem. Una de las tres puertas
 * a esos datos (con /ficha y /estado): el navegador nunca habla con Dircem.
 *
 * ABIERTA, sin sesión: queda fuera del matcher de src/proxy.ts, como la página
 * /consulta/sepulturas que la usa. Sin la configuración de Dircem, 404. El
 * límite por visitante lo aplica Dircem con `p_visitante` (src/lib/dircem/visitante.ts);
 * el pedido tiene que salir de una página de este sitio, como en /api/migue.
 */

const LARGO_MAXIMO = 4096;

export async function POST(request: Request): Promise<Response> {
  if (!dircemConfigurado()) return new Response(null, { status: 404 });
  if (!envioDelMismoSitio(request.headers)) return problema(403, "origen_no_permitido");
  if (Number(request.headers.get("content-length") ?? "0") > LARGO_MAXIMO) return problema(400, "entrada_invalida");
  let cuerpo: unknown;
  try {
    cuerpo = await request.json();
  } catch {
    return problema(400, "entrada_invalida");
  }
  const busqueda = validarBusqueda(cuerpo);
  if (!busqueda) return problema(400, "entrada_invalida");
  try {
    return respuestaDeSobre(await llamarDia(llamadaBusqueda(busqueda, visitanteDe(request.headers))), limpiarBusqueda);
  } catch {
    // llamarDia() ya dejó la operación y el código en el log; nada más (ni el texto ni la IP).
    return problema(503, "servicio_no_disponible");
  }
}
