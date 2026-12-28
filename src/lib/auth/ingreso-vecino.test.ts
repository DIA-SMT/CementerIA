import { describe, expect, it } from "vitest";
import { urlDelLogin, urlDeSalida } from "./cidituc/login";
import { nombreDePersona } from "./cidituc/nombre";
import { destinoVecino, reintentoLimpia, rutaIngresoVecino, rutaInicioCidituc, textoDeErrorVecino } from "./ingreso-vecino";
import { emitirSesion, firmarVecino, verificarSesion, verificarVecino, VIDA_VECINO_SEG } from "./sesion-token";

const SECRETO = "secreto-de-prueba-que-tiene-mas-de-32-caracteres";
const VECINO = { ciditucId: "9999", cuil: "20000000001", nombre: "Persona", apellido: "de Prueba" };

describe("las URL del login de Ciudad Digital", () => {
  it("el ingreso va en el fragmento, y el origen de la variable se limpia", () => {
    const esperado = "https://ciudaddigital.smt.gob.ar/#/login?next=cementeria&state=abc";
    expect(urlDelLogin("https://ciudaddigital.smt.gob.ar", "cementeria", "abc")).toBe(esperado);
    expect(urlDelLogin("https://ciudaddigital.smt.gob.ar/#/login?next=otra", "cementeria", "abc")).toBe(esperado);
  });
  it("logout va antes del #: adentro del fragmento no lo lee nadie", () => {
    expect(urlDelLogin("https://ciudaddigital.smt.gob.ar", "cementeria", "abc", true)).toBe(
      "https://ciudaddigital.smt.gob.ar/?logout=1#/login?next=cementeria&state=abc",
    );
    expect(urlDeSalida("https://ciudaddigital.smt.gob.ar", "cementeria")).toBe(
      "https://ciudaddigital.smt.gob.ar/?logout=1#/login?next=cementeria&salir=1",
    );
  });
});

describe("destinoVecino", () => {
  it.each(["/tramites/simulador-renovacion", "/tramites/simulador-renovacion?x=1", "/consulta/2026-1"])("acepta %s", (r) => {
    expect(destinoVecino(r)).toBe(r);
  });
  it.each([null, "", "/", "//otro.sitio", "https://otro.sitio", "/bandeja", "/admin/usuarios", "/tramitesx", "/tramites/ingresar", "/tramites/ingresar?volver=/x", "/tramites/../admin"])(
    "descarta %s",
    (r) => {
      expect(destinoVecino(r)).toBe("/tramites");
    },
  );
  it("arma las rutas del ingreso y del arranque", () => {
    expect(rutaIngresoVecino("/tramites", "sin_token")).toBe("/tramites/ingresar?error=sin_token");
    expect(rutaIngresoVecino("/bandeja")).toBe("/tramites/ingresar");
    expect(rutaInicioCidituc("/tramites/simulador-renovacion", true)).toBe(
      "/auth/cidituc/inicio?limpiar=1&volver=%2Ftramites%2Fsimulador-renovacion",
    );
  });
});

describe("los errores", () => {
  it("solo muestra códigos conocidos, sin hablarle de cuentas de agente municipal", () => {
    expect(textoDeErrorVecino("token_invalido")).not.toContain("agente");
    expect(textoDeErrorVecino("<b>hola</b>")).toBeNull();
    expect(textoDeErrorVecino("toString")).toBeNull();
    expect(textoDeErrorVecino(["sin_token"])).toBeNull();
  });
  it("limpia el token guardado solo si el problema es ese token", () => {
    expect(["token_invalido", "cuenta_inactiva", "sin_conexion", undefined].map(reintentoLimpia)).toEqual([true, true, false, false]);
  });
});

describe("la sesión del vecino", () => {
  it("va y vuelve, y vence a las ocho horas", async () => {
    const token = await firmarVecino(VECINO, SECRETO, 1_000_000);
    expect(await verificarVecino(token, SECRETO, 1_000_000 + VIDA_VECINO_SEG - 1)).toEqual(VECINO);
    expect(await verificarVecino(token, SECRETO, 1_000_000 + VIDA_VECINO_SEG + 1)).toBeNull();
    expect(await verificarVecino(token, "otro-secreto-de-prueba-de-mas-de-32-caracteres", 1_000_000)).toBeNull();
  });
  it("nunca pasa por una sesión del personal, ni al revés", async () => {
    const ahora = 1_000_000;
    const vecino = await firmarVecino({ ...VECINO, ciditucId: "1" }, SECRETO, ahora);
    expect((await verificarSesion(vecino, SECRETO, ahora)).ok).toBe(false);
    const personal = await emitirSesion({ usuarioId: 1, sesionVersion: 0, inicio: ahora }, SECRETO, ahora);
    expect(await verificarVecino(personal?.token ?? "", SECRETO, ahora)).toBeNull();
  });
});

describe("nombreDePersona", () => {
  it("normaliza lo que viene en mayúsculas y respeta lo que ya está escrito", () => {
    expect(nombreDePersona("MARIA DE LOS ANGELES")).toBe("Maria de los Angeles");
    expect(nombreDePersona("DiCaprio")).toBe("DiCaprio");
  });
});
