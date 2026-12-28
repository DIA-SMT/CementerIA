import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// El ingreso de VECINOS de punta a punta, con el backend de Cidituc simulado.

const SECRETO = "secreto-de-prueba-que-tiene-mas-de-32-caracteres";
const TOKEN = "eyJhbGciOiJIUzI1NiJ9.eyJpZCI6OTk5OX0.firma-ficticia-de-prueba";
const ORIGEN = "https://cementeria.ejemplo.invalid";
const SIMULADOR = "/tramites/simulador-renovacion";

vi.stubEnv("SESSION_SECRET", SECRETO);
vi.stubEnv("CIDITUC_VECINOS", "1");
vi.stubEnv("CIDITUC_API_URL", "https://cidituc.prueba.invalid:5000");
vi.stubEnv("CIDITUC_CALLBACK_URL", `${ORIGEN}/auth/cidituc/callback`);

// Un vecino no llega nunca a la base.
vi.mock("@/lib/auth/sesion", () => ({ dependenciasIngreso: {} }));
const backend = vi.hoisted(() => ({ status: 200, body: "", urls: [] as string[] }));
vi.mock("@/lib/auth/cidituc/https", async (original) => ({
  ...(await original<typeof import("@/lib/auth/cidituc/https")>()),
  getDeCidituc: async (url: string) => {
    backend.urls.push(url);
    return { status: backend.status, body: backend.body };
  },
}));

const inicio = await import("./inicio/route");
const callback = await import("./callback/route");
const salir = await import("./salir/route");
const { COOKIE_SESION, COOKIE_VECINO, verificarVecino, VIDA_VECINO_SEG } = await import("@/lib/auth/sesion-token");
const { COOKIE_STATE, leerFlujo } = await import("@/lib/auth/cidituc/state");

const lineas: string[] = [];
beforeEach(() => {
  backend.status = 200;
  backend.body = JSON.stringify({
    usuarioSinContraseña: { id_persona: 9999, documento_persona: "20-00000000-1", nombre_persona: "PERSONA", apellido_persona: "DE PRUEBA", validado: 1, habilita: 1 },
  });
  backend.urls = [];
  lineas.length = 0;
  for (const m of ["info", "warn", "error"] as const) vi.spyOn(console, m).mockImplementation((...a) => void lineas.push(a.join(" ")));
});

async function empezar(query = `?volver=${encodeURIComponent(SIMULADOR)}`) {
  const r = await inicio.GET(new NextRequest(`${ORIGEN}/auth/cidituc/inicio${query}`));
  const cookie = r.cookies.get(COOKIE_STATE);
  return { r, cookie, state: leerFlujo(cookie?.value)?.state ?? "" };
}

function volver(query: string, cookie?: string) {
  return callback.GET(
    new NextRequest(`${ORIGEN}/auth/cidituc/callback?${query}`, cookie ? { headers: { cookie: `${COOKIE_STATE}=${cookie}` } } : undefined),
  );
}

describe("GET /auth/cidituc/inicio", () => {
  it("deja el state en una cookie y manda al login de Ciudad Digital", async () => {
    const { r, cookie, state } = await empezar();
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe(`https://ciudaddigital.smt.gob.ar/#/login?next=cementeria&state=${state}`);
    expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: 600, path: "/" });
  });
  it("con limpiar=1 pide borrar antes el token guardado", async () => {
    expect((await empezar("?limpiar=1")).r.headers.get("location")).toMatch(/\.gob\.ar\/\?logout=1#\/login\?next=cementeria&state=/);
  });
});

describe("GET /auth/cidituc/callback", () => {
  it("valida contra el endpoint de ciudadanos, abre la sesión y vuelve a una URL limpia", async () => {
    const { cookie, state } = await empezar();
    const r = await volver(`auth=${TOKEN}&state=${state}`, cookie?.value);
    expect(r.status).toBe(303);
    expect(r.headers.get("location")).toBe(SIMULADOR);
    expect(backend.urls).toEqual(["https://cidituc.prueba.invalid:5000/usuarios/authStatus"]);
    const sesion = r.cookies.get(COOKIE_VECINO);
    expect(sesion).toMatchObject({ httpOnly: true, secure: true, sameSite: "lax", maxAge: VIDA_VECINO_SEG, path: "/" });
    expect(await verificarVecino(sesion?.value ?? "", SECRETO)).toEqual({
      ciditucId: "9999",
      cuil: "20000000001",
      nombre: "Persona",
      apellido: "De Prueba",
    });
    // Un vecino nunca recibe una sesión del personal.
    expect(r.cookies.get(COOKIE_SESION)).toBeUndefined();
    expect(r.cookies.get(COOKIE_STATE)).toMatchObject({ value: "", maxAge: 0 });
  });

  it("sin cookie, sin state, con otro state o sin token no consulta a Cidituc", async () => {
    const { cookie, state } = await empezar();
    const casos: [string, string | undefined, string][] = [
      [`auth=${TOKEN}&state=${state}`, undefined, "state_vencido"],
      [`auth=${TOKEN}`, cookie?.value, "state_ausente"],
      [`auth=${TOKEN}&state=vecino-0b7e6c1a-3f4d-4e5a-9b8c-7d6e5f4a3b2c`, cookie?.value, "state_distinto"],
      [`state=${state}`, cookie?.value, "sin_token"],
    ];
    for (const [query, c, error] of casos) {
      const r = await volver(query, c);
      expect(r.headers.get("location")).toContain(`/tramites/ingresar?error=${error}`);
      expect(r.cookies.get(COOKIE_VECINO)).toBeUndefined();
    }
    expect(backend.urls).toEqual([]);
  });

  it("con un 401 vuelve al ingreso con el destino, y ni el token ni los datos quedan en el log", async () => {
    backend.status = 401;
    const { cookie, state } = await empezar();
    const r = await volver(`auth=${TOKEN}&state=${state}`, cookie?.value);
    expect(r.headers.get("location")).toBe(`/tramites/ingresar?error=token_invalido&volver=${encodeURIComponent(SIMULADOR)}`);
    backend.status = 200;
    await volver(`auth=${TOKEN}&state=${state}`, cookie?.value);
    expect(lineas.join("\n")).not.toMatch(new RegExp(`${TOKEN}|20000000001|PERSONA`, "i"));
  });

  it("un state de personal en la URL no convierte a un vecino en personal", async () => {
    const { cookie, state } = await empezar();
    const r = await volver(`auth=${TOKEN}&state=${state.replace("vecino", "personal")}`, cookie?.value);
    expect(r.headers.get("location")).toContain("/tramites/ingresar?error=state_distinto");
    expect(r.cookies.get(COOKIE_SESION)).toBeUndefined();
    expect(backend.urls).toEqual([]);
  });

  it("con el ingreso del personal apagado, su state no entra", async () => {
    const state = "personal-0b7e6c1a-3f4d-4e5a-9b8c-7d6e5f4a3b2c";
    expect((await volver(`auth=${TOKEN}&state=${state}`, state)).headers.get("location")).toBe("/login?error=sin_configurar");
    expect(backend.urls).toEqual([]);
  });

  it("rechaza una cuenta dada de baja", async () => {
    backend.body = backend.body.replace('"habilita":1', '"habilita":0');
    const { cookie, state } = await empezar();
    const r = await volver(`auth=${TOKEN}&state=${state}`, cookie?.value);
    expect(r.headers.get("location")).toContain("error=cuenta_inactiva");
  });
});

describe("POST /auth/cidituc/salir", () => {
  const pedir = (origin: string) => salir.POST(new NextRequest(`${ORIGEN}/auth/cidituc/salir`, { method: "POST", headers: { origin, host: new URL(ORIGEN).host } }));

  it("borra la cookie y cierra también Ciudad Digital", async () => {
    const r = await pedir(ORIGEN);
    expect(r.headers.get("location")).toBe("https://ciudaddigital.smt.gob.ar/?logout=1#/login?next=cementeria&salir=1");
    expect(r.cookies.get(COOKIE_VECINO)).toMatchObject({ value: "", maxAge: 0 });
  });
  it("desde otro sitio responde 403", async () => {
    expect((await pedir("https://otro.sitio")).status).toBe(403);
  });
});
