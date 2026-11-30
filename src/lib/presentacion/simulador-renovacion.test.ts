import { describe, expect, it } from "vitest";
import { formatearPesos, leerParametrosSimulador, textoPeriodos } from "./simulador-renovacion";

describe("simulador de la renovación: presentación", () => {
  it("formatea los importes como la constancia de la Dirección", () => {
    expect(formatearPesos(33_303)).toBe("$ 33.303,00");
    expect(formatearPesos(62_652)).toBe("$ 62.652,00");
  });

  it("dice los períodos en singular o plural", () => {
    expect(textoPeriodos(1)).toBe("1 período");
    expect(textoPeriodos(3)).toBe("3 períodos");
  });

  it("lee la sección y el vencimiento de la URL, cortos y sin listas", () => {
    expect(leerParametrosSimulador({})).toBeNull();
    expect(leerParametrosSimulador({ seccion: "IV", vencimiento: "2021-11-17" })).toEqual({ seccion: "IV", vencimiento: "2021-11-17" });
    expect(leerParametrosSimulador({ seccion: ["IV", "V"], vencimiento: " 2021-11-17 " })).toEqual({ seccion: "", vencimiento: "2021-11-17" });
    expect(leerParametrosSimulador({ seccion: "x".repeat(100) })?.seccion).toHaveLength(20);
  });
});
