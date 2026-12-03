import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { leerConfigDircem, problemasUrlDircem } from "./config";
import { normalizarIP, pVisitante } from "./visitante";

const CLAVE = "00".repeat(32); // sintética

describe("p_visitante", () => {
  it("IPv4 sin cambios", () => expect(normalizarIP("203.0.113.7")).toBe("203.0.113.7"));

  it("IPv6 agrupada por /64", () => {
    expect(normalizarIP("2001:db8:abcd:12:1:2:3:4")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizarIP("2001:db8:abcd:12::9")).toBe("2001:0db8:abcd:0012::/64");
    expect(normalizarIP("2001:db8::")).toBe("2001:0db8:0000:0000::/64");
  });

  it("IPv4 mapeada en IPv6 se trata como IPv4", () => expect(normalizarIP("::ffff:198.51.100.2")).toBe("198.51.100.2"));

  it("sin IP o con basura, 0.0.0.0", () => {
    expect(normalizarIP("no-es-ip")).toBe("0.0.0.0");
    expect(normalizarIP(null)).toBe("0.0.0.0");
  });

  it("dos IPv6 del mismo /64 dan el mismo visitante", () => {
    expect(pVisitante("2001:db8:1:2::a", CLAVE)).toBe(pVisitante("2001:db8:1:2:ffff::b", CLAVE));
  });

  it("es HMAC-SHA256 en hexadecimal de 64 caracteres (el mismo cálculo que el kit de Dircem)", () => {
    const v = pVisitante("203.0.113.7", CLAVE);
    expect(v).toMatch(/^[0-9a-f]{64}$/);
    expect(v).toBe(createHmac("sha256", Buffer.from(CLAVE, "hex")).update("203.0.113.7").digest("hex"));
  });

  it("rechaza una clave corta", () => expect(() => pVisitante("203.0.113.7", "abcd")).toThrow());
});

describe("configuración", () => {
  const URL_DEMO = "postgresql://dia_lector_demo.ejemplo:secreta@aws-0-sa-east-1.pooler.supabase.com:6543/postgres";

  it("acepta la cadena de Dircem y reconoce el acceso de prueba", () => {
    const problemas: string[] = [];
    expect(leerConfigDircem(URL_DEMO, CLAVE, problemas)).toEqual({ url: URL_DEMO, claveVisitante: CLAVE, demo: true });
    expect(problemas).toEqual([]);
    expect(leerConfigDircem(URL_DEMO.replace("dia_lector_demo.", "dia_lector."), CLAVE, problemas)?.demo).toBe(false);
  });

  it("sin ninguna de las dos, no hay consulta y no es un error", () => {
    const problemas: string[] = [];
    expect(leerConfigDircem(undefined, undefined, problemas)).toBeNull();
    expect(problemas).toEqual([]);
  });

  it("van las dos juntas", () => {
    const problemas: string[] = [];
    expect(leerConfigDircem(URL_DEMO, undefined, problemas)).toBeNull();
    expect(problemas).toHaveLength(1);
  });

  it("el puerto, los parámetros y el usuario", () => {
    expect(problemasUrlDircem(URL_DEMO.replace(":6543", ":5432"))).toHaveLength(1);
    expect(problemasUrlDircem(`${URL_DEMO}?sslmode=require`)).toHaveLength(1);
    expect(problemasUrlDircem(URL_DEMO.replace("dia_lector_demo.", "postgres."))).toHaveLength(1);
    expect(problemasUrlDircem("no es una url")).toHaveLength(1);
  });

  it("los mensajes no muestran el valor", () => {
    const problemas: string[] = [];
    leerConfigDircem(URL_DEMO.replace(":6543", ":5432"), "corta", problemas);
    expect(problemas.join(" ")).not.toContain("secreta");
    expect(problemas.join(" ")).not.toContain("corta");
  });
});
