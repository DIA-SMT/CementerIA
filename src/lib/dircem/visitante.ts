import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { claveVisitanteValida } from "./config";

/**
 * `p_visitante` del contrato dia_v1 (instructivo §5; docs/dircem.md): el
 * HMAC-SHA256, en hexadecimal minúscula, de la IP del visitante con una clave
 * propia de la DIA (DIA_VISITANTE_CLAVE). Dircem lo usa para sus límites por
 * visitante y nunca recibe la IP. Las IPv6 se agrupan por /64 (un hogar o una
 * red móvil suelen tener un /64 entero), como la API v1 de Dircem.
 *
 * Del kit de referencia (lib/dircem/visitante.ts), salvo de dónde sale la IP:
 * acá es la de ipDeSolicitud() (src/lib/auth/red.ts), la X-Real-IP que nginx
 * pisa con `$remote_addr`. Sin IP (un request que no pasó por nginx, como
 * `next dev`), todos comparten el mismo visitante, 0.0.0.0: el límite se
 * vuelve más estricto, nunca más laxo.
 */

export const IP_DESCONOCIDA = "0.0.0.0";

/** Expande una IPv6 a sus 8 grupos de 4 dígitos hexadecimales. */
function expandirIPv6(ip: string): string[] {
  let texto = ip.toLowerCase().split("%")[0]!;
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(texto);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number) as [number, number, number, number];
    texto = texto.slice(0, v4.index) + ((a << 8) | b).toString(16) + ":" + ((c << 8) | d).toString(16);
  }
  const [izq, der] = texto.split("::");
  const gruposIzq = izq ? izq.split(":") : [];
  const gruposDer = der !== undefined && der !== "" ? der.split(":") : [];
  const relleno = texto.includes("::") ? Array<string>(8 - gruposIzq.length - gruposDer.length).fill("0") : [];
  return [...gruposIzq, ...relleno, ...gruposDer].map((g) => g.padStart(4, "0"));
}

/** IPv4 tal cual; IPv4 mapeada en IPv6 como IPv4; IPv6 recortada a su /64; lo demás, 0.0.0.0. */
export function normalizarIP(ip: string | null): string {
  if (!ip) return IP_DESCONOCIDA;
  const tipo = isIP(ip);
  if (tipo === 4) return ip;
  if (tipo === 6) {
    const mapeada = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/i.exec(ip);
    if (mapeada) return mapeada[1]!;
    return expandirIPv6(ip).slice(0, 4).join(":") + "::/64";
  }
  return IP_DESCONOCIDA;
}

/** `p_visitante` de una IP (la de ipDeSolicitud(), o null). */
export function pVisitante(ip: string | null, claveHex: string): string {
  if (!claveVisitanteValida(claveHex)) throw new Error("DIA_VISITANTE_CLAVE tiene que ser hexadecimal de 64 caracteres o más");
  return createHmac("sha256", Buffer.from(claveHex, "hex")).update(normalizarIP(ip)).digest("hex");
}
