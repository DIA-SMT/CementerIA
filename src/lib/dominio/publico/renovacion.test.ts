import { describe, expect, it } from "vitest";
import {
  aRomano,
  calcularRenovacion,
  numeroDeSeccion,
  SECCIONES_JARDIN,
  SECTORES_JARDIN,
  sectorDeSeccion,
  sumarAnios,
  type CalculoRenovacion,
  type ResultadoRenovacion,
} from "./renovacion";

const HOY = "2026-11-30";

function ok(c: CalculoRenovacion): ResultadoRenovacion {
  if (!c.ok) throw new Error(`se esperaba un resultado y llegó: ${c.mensaje}`);
  return c.resultado;
}

describe("secciones en romanos", () => {
  it("convierte de 1 a 40 y de vuelta", () => {
    expect(aRomano(1)).toBe("I");
    expect(aRomano(4)).toBe("IV");
    expect(aRomano(9)).toBe("IX");
    expect(aRomano(14)).toBe("XIV");
    expect(aRomano(39)).toBe("XXXIX");
    expect(aRomano(40)).toBe("XL");
    expect(SECCIONES_JARDIN).toHaveLength(40);
    SECCIONES_JARDIN.forEach((s, i) => expect(numeroDeSeccion(s)).toBe(i + 1));
  });

  it("acepta minúsculas y espacios, no formas raras ni fuera del Jardín", () => {
    expect(numeroDeSeccion(" iv ")).toBe(4);
    expect(numeroDeSeccion("IIII")).toBeNull();
    expect(numeroDeSeccion("XLI")).toBeNull();
    expect(numeroDeSeccion("4")).toBeNull();
    expect(numeroDeSeccion("")).toBeNull();
  });

  it("cada sección del Jardín tiene sector, y los sectores no se pisan", () => {
    expect(sectorDeSeccion(1)?.codigo).toBe("A");
    expect(sectorDeSeccion(4)?.codigo).toBe("A");
    expect(sectorDeSeccion(5)?.codigo).toBe("B");
    expect(sectorDeSeccion(10)?.codigo).toBe("B");
    expect(sectorDeSeccion(11)?.codigo).toBe("C");
    expect(sectorDeSeccion(40)?.codigo).toBe("C");
    for (let n = 1; n <= 40; n++) expect(SECTORES_JARDIN.filter((s) => n >= s.desde && (s.hasta === null || n <= s.hasta))).toHaveLength(1);
  });
});

describe("sumarAnios", () => {
  it("suma años y lleva el 29 de febrero al 28", () => {
    expect(sumarAnios("2026-11-17", 5)).toBe("2031-11-17");
    expect(sumarAnios("2024-02-29", 5)).toBe("2029-02-28");
    expect(sumarAnios("2024-02-29", 4)).toBe("2028-02-29");
  });
});

describe("calcularRenovacion", () => {
  it("sección I, vence el 17/11/2026: un período de $ 31.303 más el derecho de oficina ($ 874)", () => {
    const r = ok(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2026-11-17", hoy: "2026-11-17" }));
    expect(r.vencida).toBe(false);
    expect(r.periodos).toEqual([{ desde: "2026-11-17", hasta: "2031-11-17", vencido: false }]);
    expect(r.nuevoVencimiento).toBe("2031-11-17");
    expect(r.sector.codigo).toBe("A");
    expect(r.subtotal).toBe(31_303);
    expect(r.derechoOficina).toBe(874);
    expect(r.total).toBe(31_303 + 874);
  });

  it("vigente: renueva un período desde el vencimiento, no desde hoy", () => {
    const r = ok(calcularRenovacion({ seccion: "vii", ultimoVencimiento: "2027-03-10", hoy: HOY }));
    expect(r.seccion).toBe("VII");
    expect(r.vencida).toBe(false);
    expect(r.periodos).toHaveLength(1);
    expect(r.nuevoVencimiento).toBe("2032-03-10");
    expect(r.total).toBe(26_013 + 874);
  });

  it("vencida hace menos de 5 años: un período, que ya empezó", () => {
    const r = ok(calcularRenovacion({ seccion: "II", ultimoVencimiento: "2024-05-10", hoy: HOY }));
    expect(r.vencida).toBe(true);
    expect(r.periodos).toEqual([{ desde: "2024-05-10", hasta: "2029-05-10", vencido: false }]);
    expect(r.total).toBe(31_303 + 874);
  });

  it("con varios períodos atrasados: uno por cada 5 años hasta pasar hoy", () => {
    const r = ok(calcularRenovacion({ seccion: "XII", ultimoVencimiento: "2016-03-20", hoy: HOY }));
    expect(r.periodos).toEqual([
      { desde: "2016-03-20", hasta: "2021-03-20", vencido: true },
      { desde: "2021-03-20", hasta: "2026-03-20", vencido: true },
      { desde: "2026-03-20", hasta: "2031-03-20", vencido: false },
    ]);
    expect(r.subtotal).toBe(3 * 20_884);
    // El derecho de oficina va una sola vez, no por período.
    expect(r.total).toBe(3 * 20_884 + 874);
  });

  it("si el período termina justo hoy, hace falta uno más", () => {
    const r = ok(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2021-11-30", hoy: HOY }));
    expect(r.periodos.map((p) => p.hasta)).toEqual(["2026-11-30", "2031-11-30"]);
  });

  it("suma el derecho de oficina solo si se cobra", () => {
    const sin = ok(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2026-12-01", hoy: HOY, derechoOficina: null }));
    expect(sin.derechoOficina).toBeNull();
    expect(sin.total).toBe(31_303);
    const r = ok(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2026-12-01", hoy: HOY, derechoOficina: { importe: 1_000 } }));
    expect(r.derechoOficina).toBe(1_000);
    expect(r.total).toBe(32_303);
  });

  it("rechaza lo que no se puede simular", () => {
    expect(calcularRenovacion({ seccion: "", ultimoVencimiento: "2026-01-01", hoy: HOY })).toMatchObject({ ok: false, campo: "seccion" });
    expect(calcularRenovacion({ seccion: "XLV", ultimoVencimiento: "2026-01-01", hoy: HOY })).toMatchObject({ ok: false, campo: "seccion" });
    expect(calcularRenovacion({ seccion: "I", ultimoVencimiento: "", hoy: HOY })).toMatchObject({ ok: false, campo: "vencimiento" });
    expect(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2026-02-30", hoy: HOY })).toMatchObject({ ok: false, campo: "vencimiento" });
    expect(calcularRenovacion({ seccion: "I", ultimoVencimiento: "1949-12-31", hoy: HOY })).toMatchObject({ ok: false, campo: "vencimiento" });
    expect(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2031-12-01", hoy: HOY })).toMatchObject({ ok: false, campo: "vencimiento" });
    expect(calcularRenovacion({ seccion: "I", ultimoVencimiento: "2031-11-30", hoy: HOY }).ok).toBe(true);
  });
});
