import { beforeEach, describe, expect, it, vi } from "vitest";

// 23/12/2026: con CIDITUC_VECINOS=1, buscar pide el ingreso también en el servidor.

const SECRETO = "secreto-de-prueba-que-tiene-mas-de-32-caracteres";
const pedido = vi.hoisted(() => ({ cookies: new Map<string, string>() }));
vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "cementeria.ejemplo.invalid" }),
  cookies: async () => ({ get: (n: string) => (pedido.cookies.has(n) ? { value: pedido.cookies.get(n) } : undefined) }),
}));
vi.mock("@/lib/dominio/concesiones/servidor", () => ({ FUENTE_BASE: {} }));

vi.stubEnv("SESSION_SECRET", SECRETO);
vi.stubEnv("SIMULADOR_RENOVACION", "prueba");
vi.stubEnv("CIDITUC_API_URL", "https://cidituc.prueba.invalid:5000");
vi.stubEnv("CIDITUC_CALLBACK_URL", "https://cementeria.ejemplo.invalid/auth/cidituc/callback");

async function buscar(vecinos: "0" | "1") {
  vi.resetModules();
  vi.stubEnv("CIDITUC_VECINOS", vecinos);
  const { accionBuscarConcesion } = await import("./acciones");
  const { CONCESIONES_PRUEBA } = await import("@/lib/dominio/publico/concesiones");
  const datos = new FormData();
  datos.set("por", "padron");
  datos.set("valor", CONCESIONES_PRUEBA[0]?.padron ?? "");
  return accionBuscarConcesion({ tipo: "inicial" }, datos);
}

beforeEach(() => pedido.cookies.clear());

// Cada caso reimporta los módulos con otro entorno: más lento que un test común.
describe("accionBuscarConcesion y el ingreso de vecinos", { timeout: 20_000 }, () => {
  it("con el ingreso apagado, se busca sin ingresar", async () => {
    expect((await buscar("0")).tipo).toBe("ok");
  });
  it("con el ingreso prendido, sin sesión no se busca", async () => {
    expect(await buscar("1")).toMatchObject({ tipo: "error", mensaje: expect.stringContaining("Ciudadano Digital") });
  });
  it("con la sesión de un vecino, sí", async () => {
    const { COOKIE_VECINO, firmarVecino } = await import("@/lib/auth/sesion-token");
    pedido.cookies.set(COOKIE_VECINO, await firmarVecino({ ciditucId: "1", cuil: "20000000001", nombre: "P", apellido: "P" }, SECRETO));
    expect((await buscar("1")).tipo).toBe("ok");
  });
});
