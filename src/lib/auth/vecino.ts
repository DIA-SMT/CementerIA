import "server-only";
import { cookies } from "next/headers";
import { cache } from "react";
import { entorno } from "@/lib/entorno";
import { nombreCookie } from "./cookies";
import { COOKIE_VECINO, verificarVecino, type Vecino } from "./sesion-token";

/**
 * El vecino que ingresó con Ciudadano Digital, o null. Con el ingreso apagado
 * (CIDITUC_VECINOS=0) nadie tiene sesión, aunque conserve la cookie. No da
 * ningún permiso en el panel: eso es solo de `getUsuarioActual()`.
 */
export const vecinoActual = cache(async (): Promise<Vecino | null> => {
  const e = entorno();
  if (!e.ciditucVecinos) return null;
  const token = (await cookies()).get(nombreCookie(COOKIE_VECINO, e.nodeEnv))?.value;
  return token ? verificarVecino(token, e.secretoSesion) : null;
});
