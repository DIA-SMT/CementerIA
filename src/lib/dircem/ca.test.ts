import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { leerCaDircem } from "./ca";

const RAIZ = path.resolve(__dirname, "../../..");

describe("leerCaDircem", () => {
  it("por defecto, la CA de Supabase del repositorio (la misma que entregó Dircem)", () => {
    expect(leerCaDircem({}, RAIZ)).toMatch(/^-----BEGIN CERTIFICATE-----/);
  });

  it("DIRCEM_SUP_CA_PEM gana, con los \\n de un .env", () => {
    const pem = "-----BEGIN CERTIFICATE-----\\nAAAA\\n-----END CERTIFICATE-----";
    expect(leerCaDircem({ DIRCEM_SUP_CA_PEM: pem }, RAIZ)).toBe("-----BEGIN CERTIFICATE-----\nAAAA\n-----END CERTIFICATE-----\n");
  });

  it("un archivo que no existe o que no es PEM no se acepta", () => {
    expect(() => leerCaDircem({ DIRCEM_SUP_CA_FILE: "no/existe.crt" }, RAIZ)).toThrow(/no existe/);
    const dir = mkdtempSync(path.join(os.tmpdir(), "ca-dircem-"));
    writeFileSync(path.join(dir, "x.crt"), "esto no es un certificado");
    expect(() => leerCaDircem({ DIRCEM_SUP_CA_FILE: "x.crt" }, dir)).toThrow(/no es un certificado PEM/);
  });
});
