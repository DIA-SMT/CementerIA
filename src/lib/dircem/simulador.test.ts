import { describe, expect, it } from "vitest";
import type { Llamada } from "./contrato";
import { busquedaDircem, concesionDeFicha, fuenteDircem, seccionEnRomanos, ultimoVencimiento } from "./simulador";
import { limpiarFicha } from "./contrato";

// Datos sintéticos, con la forma del instructivo de Dircem (§6).
const CLAVE = "ab".repeat(32);
const REF = "r1.SINTETICO-0123456789";
const DATOS_AL = "2026-12-03T12:00:00Z";

const renglon = (cementerio = "JARDIN", tipo = "SEPULTURA/BOVEDA", ref = REF) => ({
  ref,
  cementerio,
  tipo_monumento: tipo,
  ubicacion: [
    { etiqueta: "Sección", valor: "4" },
    { etiqueta: "Cuadro", valor: "2" },
    { etiqueta: "Lote", valor: "25" },
  ],
});

const FICHA = {
  status: 200,
  codigo: "ok",
  cementerio: "JARDIN",
  tipo_monumento: "SEPULTURA/BOVEDA",
  ubicacion: renglon().ubicacion,
  padron: 900001,
  titulo: 4512,
  fecha_titulo: "2016-04-05",
  libro: 12,
  folio: 88,
  fecha_contrato: "2016-03-20",
  anios_contrato: 5,
  historial: [
    { tipos_tramite: ["ARRENDAMIENTO"], fecha_vencimiento: "2011-03-20", fecha_novedad: "2006-03-20T10:00:00-03:00" },
    { tipos_tramite: ["RENOVACION"], fecha_vencimiento: "2021-03-20", fecha_novedad: "2016-03-20T10:00:00-03:00" },
  ],
  datos_al: DATOS_AL,
};

/** Un doble de la base: responde según la función que se llama y anota las llamadas. */
function base(respuestas: { buscar?: unknown; ficha?: unknown }) {
  const llamadas: Llamada[] = [];
  const llamar = async (l: Llamada) => {
    llamadas.push(l);
    const r = l.sql.includes("dia_v1.ficha") ? respuestas.ficha : respuestas.buscar;
    return r as Record<string, unknown>;
  };
  return { llamar, llamadas };
}

describe("fuente dircem del simulador", () => {
  it("padrón → búsqueda, ficha y la concesión con su último vencimiento", async () => {
    const { llamar, llamadas } = base({ buscar: { status: 200, codigo: "ok", resultados: [renglon()], truncado: false, datos_al: DATOS_AL }, ficha: FICHA });
    const r = await fuenteDircem(llamar, CLAVE).buscar("padron", "900.001", "203.0.113.7");
    expect(r).toEqual({
      ok: true,
      concesion: {
        padron: "900001",
        nomenclatura: "",
        cementerio: "Cementerio Jardín Norte",
        seccion: "IV",
        lote: "25",
        numero: "",
        monumento: "Sepultura o bóveda",
        ultimoVencimiento: "2021-03-20",
        ubicacion: "Sección IV · Cuadro 2 · Lote 25",
        catastrales: [
          { etiqueta: "Título", valor: "Nº 4512 · 05/04/2016" },
          { etiqueta: "Contrato vigente", valor: "Desde el 20/03/2016, por 5 años" },
          { etiqueta: "Libro y folio", valor: "Libro 12 · Folio 88" },
        ],
        datosAl: DATOS_AL,
      },
    });
    expect(llamadas.map((l) => l.sql)).toEqual(["SELECT dia_v1.buscar_padron($1, $2) AS r", "SELECT dia_v1.ficha($1, $2) AS r"]);
    // p_visitante, nunca la IP.
    expect(llamadas[0]!.parametros[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(llamadas)).not.toContain("203.0.113.7");
    expect(llamadas[1]!.parametros[1]).toBe(REF);
  });

  it("la ubicación del Jardín va como cuadro, zona y lote del contrato", () => {
    expect(busquedaDircem("nomenclatura", "IV-2-25")).toEqual({ tipo: "nomenclatura", cementerio_id: 3, tipo_monumento_id: 1, cuadro: 4, zona: 2, lote: 25 });
    expect(busquedaDircem("nomenclatura", "4 2 25")).toEqual(busquedaDircem("nomenclatura", "iv/02/025"));
    expect(busquedaDircem("nomenclatura", "XLI-2-25")).toBeNull();
    expect(busquedaDircem("nomenclatura", "3-01-02-25-1")).toBeNull();
    expect(busquedaDircem("padron", "0")).toBeNull();
  });

  it("sin resultados, no encontrada (y sin pedir la ficha)", async () => {
    const { llamar, llamadas } = base({ buscar: { status: 200, codigo: "ok", resultados: [], truncado: false, datos_al: DATOS_AL } });
    expect(await fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null)).toEqual({ ok: false, motivo: "no_encontrada" });
    expect(llamadas).toHaveLength(1);
  });

  it("un padrón de otro cementerio o monumento: aviso, sin pedir la ficha", async () => {
    const { llamar, llamadas } = base({ buscar: { status: 200, codigo: "ok", resultados: [renglon("OESTE", "MAUSOLEO")], truncado: false } });
    const r = await fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null);
    expect(r).toMatchObject({ ok: false, motivo: "aviso" });
    expect(r.ok ? "" : "mensaje" in r ? r.mensaje : "").toContain("Mausoleo, Cementerio del Oeste");
    expect(llamadas).toHaveLength(1);
  });

  it("varias sepulturas del Jardín con el mismo padrón: que busque por ubicación", async () => {
    const { llamar } = base({ buscar: { status: 200, codigo: "ok", resultados: [renglon(), renglon(undefined, undefined, `${REF}-2`)], truncado: false } });
    expect(await fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null)).toMatchObject({ ok: false, motivo: "aviso" });
  });

  it("429 → límite con los segundos de espera, sin reintentar", async () => {
    const { llamar, llamadas } = base({ buscar: { status: 429, codigo: "servidor_ocupado", reintento: 42, detail: "x" } });
    expect(await fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null)).toEqual({
      ok: false,
      motivo: "limite",
      mensaje: "Servidor ocupado, intente más tarde.",
      reintento: 42,
    });
    expect(llamadas).toHaveLength(1);
  });

  it("429 en la ficha, también", async () => {
    const { llamar } = base({ buscar: { status: 200, codigo: "ok", resultados: [renglon()] }, ficha: { status: 429, codigo: "servidor_ocupado", reintento: 5 } });
    expect(await fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null)).toMatchObject({ motivo: "limite", reintento: 5 });
  });

  it("un error de la base tira (la acción muestra el mensaje genérico)", async () => {
    const { llamar } = base({ buscar: { status: 500, codigo: "interno" } });
    await expect(fuenteDircem(llamar, CLAVE).buscar("padron", "900001", null)).rejects.toThrow(/dircem/);
  });
});

describe("de la ficha a la concesión", () => {
  it("el último vencimiento es el mayor entre el historial y el contrato vigente", () => {
    expect(ultimoVencimiento(limpiarFicha(FICHA))).toBe("2021-03-20");
    expect(ultimoVencimiento(limpiarFicha({ ...FICHA, anios_contrato: 10 }))).toBe("2026-03-20");
    expect(ultimoVencimiento(limpiarFicha({ ...FICHA, historial: [], fecha_contrato: null }))).toBeNull();
  });

  it("sin vencimiento o sin sección, un aviso en vez de inventar", () => {
    expect(concesionDeFicha(limpiarFicha({ ...FICHA, historial: [], fecha_contrato: null }))).toHaveProperty("error");
    expect(concesionDeFicha(limpiarFicha({ ...FICHA, ubicacion: [{ etiqueta: "Lote", valor: "25" }] }))).toHaveProperty("error");
  });

  it("la sección en números o en romanos, dentro del Jardín", () => {
    expect(seccionEnRomanos("4")).toBe("IV");
    expect(seccionEnRomanos("xii")).toBe("XII");
    expect(seccionEnRomanos("0")).toBeNull();
    expect(seccionEnRomanos("41")).toBeNull();
    expect(seccionEnRomanos("")).toBeNull();
  });
});
