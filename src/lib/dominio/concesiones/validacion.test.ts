import { describe, expect, it } from "vitest";
import { leerCsvConcesiones, leerFecha, leerFilaConcesion, MAXIMO_FILAS_CSV, partirLinea } from "./validacion";

describe("leerFecha", () => {
  it("acepta día/mes/año y año-mes-día", () => {
    expect(leerFecha("15/02/2027")).toBe("2027-02-15");
    expect(leerFecha("5-2-2027")).toBe("2027-02-05");
    expect(leerFecha("2027-02-15")).toBe("2027-02-15");
  });

  it("rechaza fechas que no existen o con otra forma", () => {
    expect(leerFecha("30/02/2027")).toBeNull();
    expect(leerFecha("02/15/27")).toBeNull();
    expect(leerFecha("mañana")).toBeNull();
  });
});

describe("leerFilaConcesion", () => {
  it("normaliza padrón, nomenclatura, sección, lote y número", () => {
    const r = leerFilaConcesion({ padron: " 0900101 ", nomenclatura: "3-01-02-25-1", seccion: "iv", lote: "025", numero: "", ultimoVencimiento: "15/02/2027" });
    expect(r).toEqual({
      ok: true,
      datos: {
        padron: "0900101",
        padronNorm: "900101",
        nomenclatura: "3-01-02-25-1",
        nomenclaturaNorm: "3-1-2-25-1",
        seccion: "IV",
        lote: "25",
        numero: null,
        ultimoVencimiento: "2027-02-15",
      },
    });
  });

  it("devuelve cada error en su campo", () => {
    const r = leerFilaConcesion({ padron: "12a", nomenclatura: "3/x", seccion: "XLV", lote: "", ultimoVencimiento: "1949-12-31" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.map((e) => e.ruta)).toEqual(["padron", "nomenclatura", "seccion", "lote", "ultimoVencimiento"]);
  });

  it("los obligatorios: padrón, sección, lote y vencimiento", () => {
    const r = leerFilaConcesion({});
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.map((e) => e.ruta)).toEqual(["padron", "seccion", "lote", "ultimoVencimiento"]);
  });
});

describe("partirLinea", () => {
  it("respeta las comillas", () => {
    expect(partirLinea('900101;"3-01-02-25-1";I', ";")).toEqual(["900101", "3-01-02-25-1", "I"]);
    expect(partirLinea('a,"b, c",d', ",")).toEqual(["a", "b, c", "d"]);
    expect(partirLinea('"con ""comillas""",x', ",")).toEqual(['con "comillas"', "x"]);
  });
});

describe("leerCsvConcesiones", () => {
  it("lee un CSV con punto y coma, BOM y encabezados con acentos", () => {
    const csv = "﻿Padrón;Nomenclatura;Sección;Lote;Número;Último vencimiento\r\n900101;3-01-02-25-1;I;25;1;15/02/2027\r\n\r\n900102;;VII;12;;2024-05-10\r\n";
    const r = leerCsvConcesiones(csv);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.filas.map((f) => [f.linea, f.datos.padronNorm, f.datos.seccion, f.datos.nomenclatura, f.datos.ultimoVencimiento])).toEqual([
        [2, "900101", "I", "3-01-02-25-1", "2027-02-15"],
        [4, "900102", "VII", null, "2024-05-10"],
      ]);
    }
  });

  it("acepta coma, columnas en otro orden y sin las opcionales", () => {
    const r = leerCsvConcesiones("vencimiento,lote,seccion,padron\n2026-11-17,8,XII,900103\n");
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.filas[0]!.datos).toMatchObject({ padronNorm: "900103", lote: "8", seccion: "XII", numero: null, nomenclatura: null });
  });

  it("si falta una columna obligatoria, lo dice con el encabezado esperado", () => {
    const r = leerCsvConcesiones("padron;seccion;lote\n1;I;2\n");
    expect(r).toEqual({ ok: false, errores: [{ linea: 1, mensaje: expect.stringContaining("ultimo_vencimiento") }] });
  });

  it("junta los errores con su línea y no devuelve ninguna fila", () => {
    const csv = ["padron;nomenclatura;seccion;lote;numero;ultimo_vencimiento", "900101;3-1-2-25-1;I;25;1;15/02/2027", "900101;;II;3;;15/02/2027", "900104;3-01-02-25-1;II;4;;15/02/2027", "abc;;II;5;;15/02/2027"].join("\n");
    const r = leerCsvConcesiones(csv);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.errores.map((e) => e.linea)).toEqual([3, 4, 5]);
      expect(r.errores[0]!.mensaje).toContain("ya está en la línea 2");
      expect(r.errores[1]!.mensaje).toContain("nomenclatura");
    }
  });

  it("vacío o sin filas es error", () => {
    expect(leerCsvConcesiones("  \n").ok).toBe(false);
    expect(leerCsvConcesiones("padron;seccion;lote;ultimo_vencimiento\n").ok).toBe(false);
  });

  it(`corta en ${MAXIMO_FILAS_CSV} filas`, () => {
    const filas = Array.from({ length: MAXIMO_FILAS_CSV + 1 }, (_, i) => `${i + 1};I;${i + 1};2027-01-01`);
    const r = leerCsvConcesiones(["padron;seccion;lote;ultimo_vencimiento", ...filas].join("\n"));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errores.at(-1)!.mensaje).toContain("más de");
  });
});
