import { describe, expect, it } from "vitest";
import {
  interpretarSobre,
  limpiarBusqueda,
  limpiarEstado,
  limpiarFicha,
  llamadaBusqueda,
  problema,
  refValida,
  respuestaDeSobre,
  rotulos,
  validarBusqueda,
} from "./contrato";

// Los ejemplos son los sintéticos del instructivo de Dircem (§6).
const REF = "r1.SINTETICO-0123456789";

describe("validarBusqueda", () => {
  it("acepta las tres búsquedas del contrato", () => {
    expect(validarBusqueda({ tipo: "padron", padron: 900001 })).toEqual({ tipo: "padron", padron: 900001 });
    expect(validarBusqueda({ tipo: "nomenclatura", cementerio_id: 2, tipo_monumento_id: 6, cuadro: 5, zona: 2, lote: 40 })).not.toBeNull();
    expect(validarBusqueda({ tipo: "expediente", expediente: "900101/24" })).toEqual({ tipo: "expediente", expediente: "900101/24" });
  });

  it.each([
    null,
    [],
    "x",
    { tipo: "padron", padron: 0 },
    { tipo: "padron", padron: "1" },
    { tipo: "padron", padron: 1.5 },
    { tipo: "padron", padron: 100_000_000 },
    { tipo: "padron", padron: 1, extra: 1 },
    { tipo: "nomenclatura", cementerio_id: 4, tipo_monumento_id: 1, cuadro: 1, zona: 1, lote: 1 },
    { tipo: "nomenclatura", cementerio_id: 1, tipo_monumento_id: 1, cuadro: 100, zona: 1, lote: 1 },
    { tipo: "nomenclatura", cementerio_id: 1, tipo_monumento_id: 1, cuadro: 1, zona: 1 },
    { tipo: "expediente", expediente: "0/24" },
    { tipo: "expediente", expediente: "1%/24" },
    { tipo: "expediente", expediente: "123/2024" },
    { tipo: "nombre", nombre: "EJEMPLO" },
  ])("rechaza %j", (cuerpo) => {
    expect(validarBusqueda(cuerpo)).toBeNull();
  });
});

describe("llamadas", () => {
  it("van siempre parametrizadas", () => {
    const l = llamadaBusqueda({ tipo: "expediente", expediente: "1/24'; DROP TABLE x; --" }, "v");
    expect(l.sql).toBe("SELECT dia_v1.buscar_expediente($1, $2) AS r");
    expect(l.parametros).toEqual(["v", "1/24'; DROP TABLE x; --"]);
  });

  it("la nomenclatura pasa los seis parámetros en el orden del contrato", () => {
    const l = llamadaBusqueda({ tipo: "nomenclatura", cementerio_id: 3, tipo_monumento_id: 1, cuadro: 1, zona: 1, lote: 27 }, "v");
    expect(l.sql).toBe("SELECT dia_v1.buscar_nomenclatura($1, $2, $3, $4, $5, $6) AS r");
    expect(l.parametros).toEqual(["v", 3, 1, 1, 1, 27]);
  });

  it("la ref se acota por largo y nada más", () => {
    expect(refValida(REF)).toBe(true);
    expect(refValida("corta")).toBe(false);
    expect(refValida("x".repeat(201))).toBe(false);
    expect(refValida(12)).toBe(false);
  });
});

describe("rótulos", () => {
  it("según cementerio y tipo", () => {
    expect(rotulos(2, 6)).toEqual(["Galería", "Tamaño", "Nº de nicho"]);
    expect(rotulos(3, 1)).toEqual(["Sección", "Cuadro", "Lote"]);
    expect(rotulos(1, 4)).toEqual(["Cuadro", "Zona", "Lote"]);
  });
});

describe("lista de campos permitidos", () => {
  it("la búsqueda copia solo los campos del contrato", () => {
    const r = limpiarBusqueda({
      status: 200,
      codigo: "ok",
      resultados: [
        { ref: REF, cementerio: "OESTE", tipo_monumento: "MAUSOLEO", ubicacion: [{ etiqueta: "Cuadro", valor: "1", extra: "x" }], titular: "NOMBRE" },
        { ref: "corta" },
      ],
      truncado: false,
      datos_al: "2026-11-30T21:00:00Z",
      dni: "12345678",
    });
    expect(r).toEqual({
      resultados: [{ ref: REF, cementerio: "OESTE", tipo_monumento: "MAUSOLEO", ubicacion: [{ etiqueta: "Cuadro", valor: "1" }] }],
      truncado: false,
      datos_al: "2026-11-30T21:00:00Z",
    });
  });

  it("la ficha descarta lo que no conoce y deja null lo que falta", () => {
    const f = limpiarFicha({
      cementerio: "OESTE",
      tipo_monumento: "MAUSOLEO",
      ubicacion: [{ etiqueta: "Cuadro", valor: "1" }],
      padron: 900001,
      fecha_titulo: null,
      estado_tramite: { codigo: "en_tramite", texto: "En trámite" },
      historial: [{ tipos_tramite: ["RENOVACION", "TRANSFERENCIA"], fecha_vencimiento: "2046-05-01", fecha_novedad: "2021-05-10T10:20:30-03:00", solicitante: "X" }],
      titular: { nombre: "NO TIENE QUE PASAR" },
      datos_al: "2026-11-30T21:00:00Z",
    });
    expect(f).not.toHaveProperty("titular");
    expect(f.padron).toBe(900001);
    expect(f.expediente).toBeNull();
    expect(f.fecha_titulo).toBeNull();
    expect(f.estado_tramite).toEqual({ codigo: "en_tramite", texto: "En trámite" });
    expect(f.historial[0]).not.toHaveProperty("solicitante");
    expect(f.historial[0]?.fecha_vencimiento).toBe("2046-05-01");
    expect(f.historial[0]?.anios).toBeNull();
  });

  it("un estado de trámite desconocido queda en null («Sin dato»)", () => {
    expect(limpiarFicha({ estado_tramite: { codigo: "otro", texto: "?" } }).estado_tramite).toBeNull();
  });

  it("una fecha o un instante mal formados quedan en null", () => {
    const f = limpiarFicha({ fecha_contrato: "01/03/2020", datos_al: "ayer" });
    expect(f.fecha_contrato).toBeNull();
    expect(f.datos_al).toBeNull();
  });

  it("el estado", () => {
    expect(limpiarEstado({ estado: "ok", datos_al: "2026-11-30T21:00:00Z", contrato: "dia_v1.1", otro: 1 })).toEqual({
      estado: "ok",
      datos_al: "2026-11-30T21:00:00Z",
      contrato: "dia_v1.1",
    });
    expect(limpiarEstado({ estado: "raro" }).estado).toBe("degradado");
  });
});

describe("interpretarSobre", () => {
  it("ok", () => {
    expect(interpretarSobre({ status: 200, codigo: "ok", resultados: [] })).toMatchObject({ ok: true });
  });

  it("429 trae los segundos de espera; sin ellos, 60", () => {
    expect(interpretarSobre({ status: 429, codigo: "servidor_ocupado", reintento: 17 })).toEqual({ ok: false, status: 429, codigo: "servidor_ocupado", reintento: 17 });
    expect(interpretarSobre({ status: 429, codigo: "servidor_ocupado" })).toMatchObject({ reintento: 60 });
  });

  it("un status que no es del contrato se vuelve 503", () => {
    expect(interpretarSobre({ status: 418, codigo: "tetera" })).toMatchObject({ ok: false, status: 503 });
    expect(interpretarSobre(null)).toMatchObject({ ok: false, status: 503, codigo: "respuesta_invalida" });
  });
});

describe("respuestas HTTP", () => {
  it("429 → problem+json con Retry-After y sin el texto de la base", async () => {
    const r = respuestaDeSobre({ status: 429, codigo: "servidor_ocupado", detail: "texto de la base", reintento: 17 }, limpiarBusqueda);
    expect(r.status).toBe(429);
    expect(r.headers.get("Retry-After")).toBe("17");
    expect(r.headers.get("Content-Type")).toBe("application/problem+json");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    const cuerpo = await r.json();
    expect(cuerpo.codigo).toBe("servidor_ocupado");
    expect(cuerpo.detail).not.toContain("base");
  });

  it("ok → 200 sin status ni codigo, sin caché", async () => {
    const r = respuestaDeSobre({ status: 200, codigo: "ok", resultados: [], truncado: false, datos_al: null }, limpiarBusqueda);
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(await r.json()).toEqual({ resultados: [], truncado: false, datos_al: null });
  });

  it("problema sin reintento no manda Retry-After", () => {
    expect(problema(400, "entrada_invalida").headers.get("Retry-After")).toBeNull();
  });
});
