import { describe, expect, it } from "vitest";
import { codificarFlujo, COOKIE_STATE, leerFlujo, nuevoState, quienIngresa, VIDA_STATE_SEG } from "./state";

const STATE = "personal-0b7e6c1a-3f4d-4e5a-9b8c-7d6e5f4a3b2c";

describe("el state", () => {
  it("dice quién ingresa, y cada uno es distinto", () => {
    expect(quienIngresa(nuevoState("personal"))).toBe("personal");
    expect(quienIngresa(nuevoState("vecino"))).toBe("vecino");
    expect(nuevoState("vecino")).not.toBe(nuevoState("vecino"));
    expect(quienIngresa("admin-0b7e6c1a-3f4d-4e5a-9b8c-7d6e5f4a3b2c")).toBeNull();
  });
});

describe("cookie del flujo", () => {
  it("se llama cem_cidituc_state y vive diez minutos", () => {
    expect(COOKIE_STATE).toBe("cem_cidituc_state");
    expect(VIDA_STATE_SEG).toBe(600);
  });

  it("guarda el state solo, o con el destino", () => {
    expect(leerFlujo(codificarFlujo(STATE, null))).toEqual({ state: STATE, quien: "personal", volver: null });
    expect(leerFlujo(codificarFlujo(STATE, "/expedientes/2026-00012?pestaña=historial; x"))).toEqual({
      state: STATE,
      quien: "personal",
      volver: "/expedientes/2026-00012?pestaña=historial; x",
    });
  });

  it("el valor no lleva caracteres que rompan una cookie", () => {
    expect(codificarFlujo(STATE, "/a b;c,d")).toMatch(/^[a-z0-9-]+\.[A-Za-z0-9_-]+$/);
  });

  it.each([[undefined], [""], ["no-es-un-uuid"], [STATE.slice(9)], [STATE.toUpperCase()], [`x${STATE}`]])(
    "rechaza un valor sin forma de state: %j",
    (valor) => {
      expect(leerFlujo(valor)).toBeNull();
    },
  );
});
