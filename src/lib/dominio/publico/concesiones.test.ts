import { describe, expect, it } from "vitest";
import { CONCESIONES_PRUEBA, FUENTE_PRUEBA, normalizarNomenclatura, normalizarPadron } from "./concesiones";

describe("normalizarPadron", () => {
  it("deja solo los dígitos, sin ceros a la izquierda", () => {
    expect(normalizarPadron("900101")).toBe("900101");
    expect(normalizarPadron(" 000900101 ")).toBe("900101");
    expect(normalizarPadron("900.101")).toBe("900101");
    expect(normalizarPadron("0")).toBe("0");
  });

  it("rechaza lo que no es un padrón", () => {
    expect(normalizarPadron("")).toBeNull();
    expect(normalizarPadron("90a101")).toBeNull();
    expect(normalizarPadron("12345678901")).toBeNull();
  });
});

describe("normalizarNomenclatura", () => {
  it("acepta guiones, puntos, barras o espacios y saca los ceros", () => {
    expect(normalizarNomenclatura("3-01-02-25-1")).toBe("3-1-2-25-1");
    expect(normalizarNomenclatura("3.1.2.25.1")).toBe("3-1-2-25-1");
    expect(normalizarNomenclatura("3 / 01 / 02 / 25 / 1")).toBe("3-1-2-25-1");
    expect(normalizarNomenclatura("3 01 02 25 1")).toBe("3-1-2-25-1");
  });

  it("rechaza lo que no tiene forma de nomenclatura", () => {
    expect(normalizarNomenclatura("")).toBeNull();
    expect(normalizarNomenclatura("301022")).toBeNull();
    expect(normalizarNomenclatura("3-a-2")).toBeNull();
    expect(normalizarNomenclatura("3--1")).toBeNull();
  });
});

describe("FUENTE_PRUEBA", () => {
  it("encuentra por padrón o por nomenclatura, escritos de cualquier forma", async () => {
    expect(await FUENTE_PRUEBA.buscar("padron", "0900101", null)).toEqual({ ok: true, concesion: CONCESIONES_PRUEBA[0] });
    expect(await FUENTE_PRUEBA.buscar("nomenclatura", "3.7.4.12.3", null)).toEqual({ ok: true, concesion: CONCESIONES_PRUEBA[1] });
    expect(await FUENTE_PRUEBA.buscar("padron", "3-01-02-25-1", null)).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(await FUENTE_PRUEBA.buscar("padron", "123", null)).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(FUENTE_PRUEBA.prueba).toBe(true);
  });

  it("no tiene ningún dato personal", () => {
    for (const c of CONCESIONES_PRUEBA) {
      expect(Object.keys(c).sort()).toEqual(["cementerio", "lote", "monumento", "nomenclatura", "numero", "padron", "seccion", "ultimoVencimiento"]);
    }
  });
});
