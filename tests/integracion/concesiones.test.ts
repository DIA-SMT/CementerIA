// El registro de concesiones (30/11/2026; migración *_concesiones) contra la
// base real: lo que carga la Dirección desde /admin/concesiones (alta,
// modificación, baja, CSV) con su constancia en auditoria.cambios, el permiso,
// los CHECKs aunque se escriba por fuera de la app, y la búsqueda pública del
// simulador con su límite por IP.
//
// Lo del dominio corre en una transacción que se deshace (./admin.ts).

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { crearServicioConcesiones, MAXIMO_BUSQUEDAS_IP, type ServicioConcesiones } from "@/lib/dominio/concesiones";
import { PermisoDenegado, type UsuarioPermisos } from "@/lib/dominio/permisos";
import { procesarConcesiones } from "@/lib/presentacion/acciones-concesiones";
import { tareaPurgarBusquedasConcesion } from "@/lib/tareas/programadas";
import { conServiciosQueSeDeshacen, type ServiciosEnTransaccion } from "./admin";
import { asegurarSemilla, usuario } from "./dominio";
import { clientePrisma, enTransaccion, fijarActor, intentar, SISTEMA } from "./helper";

const prisma = clientePrisma();
let direccion: UsuarioPermisos;
let adminSistema: UsuarioPermisos;
let mesa: UsuarioPermisos;

beforeAll(async () => {
  await asegurarSemilla(prisma);
  [direccion, adminSistema, mesa] = await Promise.all([usuario(prisma, "DIRECCION"), usuario(prisma, "ADMIN"), usuario(prisma, "MESA_ENTRADAS")]);
});
afterAll(() => prisma.$disconnect());

function conConcesiones<T>(fn: (s: ServiciosEnTransaccion & { concesiones: ServicioConcesiones }) => Promise<T>): Promise<T> {
  return conServiciosQueSeDeshacen(prisma, (s) => fn({ ...s, concesiones: crearServicioConcesiones({ leer: s.tx, escribir: s.escribir }) }));
}

const UNA = { padron: "0900101", nomenclatura: "3-01-02-25-1", seccion: "i", lote: "025", numero: "1", ultimoVencimiento: "15/02/2027" };

describe("el registro de concesiones, auditado", () => {
  it("alta, sin cambios, modificación y baja; todo en auditoria.cambios con autor y motivo", async () => {
    await conConcesiones(async ({ concesiones, tx }) => {
      const alta = await concesiones.guardar(direccion, UNA, "Carga inicial");
      expect(alta).toMatchObject({ creada: true, repetido: false });
      expect(await concesiones.guardar(direccion, { ...UNA, id: alta.id })).toMatchObject({ repetido: true });
      expect(await concesiones.guardar(adminSistema, { ...UNA, id: alta.id, ultimoVencimiento: "2032-02-15" }, "Renovó")).toMatchObject({ repetido: false });

      const fila = await tx.concesion.findUniqueOrThrow({ where: { id: alta.id }, include: { cementerio: true, tipoMonumento: true } });
      expect(fila).toMatchObject({ padron: "0900101", padronNorm: "900101", nomenclaturaNorm: "3-1-2-25-1", seccion: "I", lote: "25", numero: "1", activa: true });
      expect(fila.cementerio.codigo).toBe("JARDIN_NORTE");
      expect(fila.tipoMonumento.codigo).toBe("SEPULTURA");

      expect(await concesiones.baja(direccion, alta.id, "Error de carga")).toMatchObject({ repetido: false });
      expect(await concesiones.baja(direccion, alta.id)).toMatchObject({ repetido: true });

      const audit = await tx.auditoriaCambio.findMany({ where: { tabla: "concesiones", registroId: String(alta.id) }, orderBy: { id: "asc" } });
      expect(audit.map((a) => [a.operacion, a.usuarioId, a.motivo])).toEqual([
        ["I", direccion.id, "Carga inicial"],
        ["U", adminSistema.id, "Renovó"],
        ["U", direccion.id, "Error de carga"],
      ]);
    });
  });

  it("un padrón o una nomenclatura no se repiten entre las activas; dada de baja, se puede volver a cargar", async () => {
    await conConcesiones(async ({ concesiones }) => {
      const a = await concesiones.guardar(direccion, UNA);
      await expect(concesiones.guardar(direccion, { ...UNA, nomenclatura: "" })).rejects.toMatchObject({ codigo: "validacion", errores: [{ ruta: "padron" }] });
      await expect(concesiones.guardar(direccion, { ...UNA, padron: "900999" })).rejects.toMatchObject({ codigo: "validacion", errores: [{ ruta: "nomenclatura" }] });
      await concesiones.baja(direccion, a.id);
      expect(await concesiones.guardar(direccion, UNA)).toMatchObject({ creada: true });
    });
  });

  it("los operadores no pueden; la Server Action lo traduce", async () => {
    await conConcesiones(async ({ concesiones }) => {
      await expect(concesiones.guardar(mesa, UNA)).rejects.toBeInstanceOf(PermisoDenegado);
      await expect(concesiones.listar(mesa)).rejects.toBeInstanceOf(PermisoDenegado);
      expect(await procesarConcesiones(concesiones, mesa, { accion: "guardar", datos: UNA })).toMatchObject({ ok: false, codigo: "permiso" });
      expect(await procesarConcesiones(concesiones, direccion, { accion: "guardar", datos: { ...UNA, seccion: "XLV" } })).toMatchObject({
        ok: false,
        codigo: "validacion",
        errores: [{ ruta: "seccion" }],
      });
    });
  });

  it("el listado filtra por padrón, nomenclatura o sección, y separa las bajas", async () => {
    await conConcesiones(async ({ concesiones }) => {
      const a = await concesiones.guardar(direccion, UNA);
      await concesiones.guardar(direccion, { padron: "900102", seccion: "VII", lote: "12", ultimoVencimiento: "2024-05-10" });
      expect((await concesiones.listar(direccion, { q: "900101" })).filas.map((f) => f.padron)).toEqual(["0900101"]);
      expect((await concesiones.listar(direccion, { q: "3-1-2" })).filas.map((f) => f.padron)).toEqual(["0900101"]);
      expect((await concesiones.listar(direccion, { q: "vii" })).filas.map((f) => f.padron)).toEqual(["900102"]);
      await concesiones.baja(direccion, a.id);
      expect((await concesiones.listar(direccion, { bajas: true })).filas.map((f) => f.padron)).toEqual(["0900101"]);
      expect((await concesiones.listar(direccion)).activas).toBe(1);
    });
  });
});

describe("la importación del CSV", () => {
  const ENCABEZADO = "padron;nomenclatura;seccion;lote;numero;ultimo_vencimiento";

  it("agrega las nuevas, actualiza por padrón y cuenta las que no cambian", async () => {
    await conConcesiones(async ({ concesiones, tx }) => {
      await concesiones.guardar(direccion, UNA);
      const csv = [ENCABEZADO, "900101;3-01-02-25-1;I;25;1;15/02/2032", "900102;;VII;12;;10/05/2024", "900103;3-12-01-08-2;XII;8;2;20/03/2016"].join("\n");
      expect(await concesiones.importar(direccion, csv)).toEqual({ ok: true, creadas: 2, actualizadas: 1, iguales: 0 });
      expect(await concesiones.importar(direccion, csv)).toEqual({ ok: true, creadas: 0, actualizadas: 0, iguales: 3 });

      const filas = await tx.concesion.findMany({ where: { activa: true }, orderBy: { padronNorm: "asc" } });
      expect(filas.map((f) => [f.padronNorm, f.seccion, f.ultimoVencimiento.toISOString().slice(0, 10)])).toEqual([
        ["900101", "I", "2032-02-15"],
        ["900102", "VII", "2024-05-10"],
        ["900103", "XII", "2016-03-20"],
      ]);
      const audit = await tx.auditoriaCambio.findMany({ where: { tabla: "concesiones" } });
      expect(audit.filter((a) => a.operacion === "I")).toHaveLength(3);
      expect(audit.filter((a) => a.operacion === "U")).toHaveLength(1);
      expect(audit.every((a) => a.usuarioId === direccion.id)).toBe(true);
    });
  });

  it("todo o nada: una nomenclatura de otra concesión frena el archivo entero", async () => {
    await conConcesiones(async ({ concesiones, tx }) => {
      await concesiones.guardar(direccion, UNA);
      const csv = [ENCABEZADO, "900104;;II;4;;15/02/2027", "900105;3-01-02-25-1;II;5;;15/02/2027"].join("\n");
      expect(await concesiones.importar(direccion, csv)).toEqual({ ok: false, errores: [{ linea: 3, mensaje: expect.stringContaining("900101") }] });
      expect(await tx.concesion.count({ where: { padronNorm: "900104" } })).toBe(0);
      const r = await procesarConcesiones(concesiones, direccion, { accion: "importar", contenido: csv });
      expect(r).toMatchObject({ ok: false, codigo: "validacion", errores: [{ ruta: "archivo", mensaje: expect.stringMatching(/^Línea 3: /) }] });
    });
  });
});

describe("la búsqueda pública del simulador", () => {
  it("encuentra por padrón o nomenclatura entre las activas y devuelve solo la ubicación y el vencimiento", async () => {
    await conConcesiones(async ({ concesiones }) => {
      const a = await concesiones.guardar(direccion, UNA);
      const r = await concesiones.buscarPublica("padron", "900101", "198.51.100.7");
      expect(r).toEqual({
        ok: true,
        concesion: {
          padron: "0900101",
          nomenclatura: "3-01-02-25-1",
          cementerio: "Cementerio Jardín Norte",
          seccion: "I",
          lote: "25",
          numero: "1",
          monumento: expect.any(String),
          ultimoVencimiento: "2027-02-15",
        },
      });
      expect(await concesiones.buscarPublica("nomenclatura", "3.1.2.25.1", null)).toMatchObject({ ok: true });
      expect(await concesiones.buscarPublica("padron", "1", null)).toEqual({ ok: false, motivo: "no_encontrada" });
      await concesiones.baja(direccion, a.id);
      expect(await concesiones.buscarPublica("padron", "900101", null)).toEqual({ ok: false, motivo: "no_encontrada" });
    });
  });

  it(`frena a las ${MAXIMO_BUSQUEDAS_IP} búsquedas por IP y deja constancia sin lo buscado`, async () => {
    await conConcesiones(async ({ concesiones, tx }) => {
      const ip = "198.51.100.23";
      for (let i = 0; i < MAXIMO_BUSQUEDAS_IP; i++) {
        expect(await concesiones.buscarPublica("padron", String(i + 1), ip)).toEqual({ ok: false, motivo: "no_encontrada" });
      }
      expect(await concesiones.buscarPublica("padron", "900101", ip)).toMatchObject({ ok: false, motivo: "limite" });
      // Otra IP sigue pudiendo.
      expect(await concesiones.buscarPublica("padron", "1", "198.51.100.24")).toEqual({ ok: false, motivo: "no_encontrada" });
      const filas = await tx.busquedaConcesion.findMany({ where: { ip } });
      expect(filas.map((f) => f.resultado).sort()).toEqual([...Array(MAXIMO_BUSQUEDAS_IP).fill("no_encontrada"), "bloqueada"].sort());
      expect(Object.keys(filas[0]!).sort()).toEqual(["en", "id", "ip", "resultado"]);
    });
  });
});

describe("la base (migración *_concesiones)", () => {
  it("los CHECKs rechazan lo que la app no escribiría", async () => {
    await enTransaccion("app", async (c) => {
      await fijarActor(c, SISTEMA);
      const insertar = (cols: Record<string, unknown>) => {
        const base = {
          cementerio_id: "(SELECT id FROM cementerios WHERE codigo = 'JARDIN_NORTE')",
          tipo_monumento_id: "(SELECT id FROM tipos_monumento WHERE codigo = 'SEPULTURA')",
        };
        const valores = { padron: "1", padron_norm: "1", seccion: "I", lote: "1", ultimo_vencimiento: "2027-01-01", ...cols };
        const nombres = Object.keys(valores);
        return intentar(
          c,
          `INSERT INTO concesiones (cementerio_id, tipo_monumento_id, ${nombres.join(", ")}) VALUES (${base.cementerio_id}, ${base.tipo_monumento_id}, ${nombres.map((_, i) => `$${i + 1}`).join(", ")})`,
          Object.values(valores),
        );
      };
      expect(await insertar({})).toMatchObject({ ok: true });
      expect(await insertar({ padron: "2", padron_norm: "02" })).toMatchObject({ ok: false, error: expect.stringContaining("concesiones_padron_norm_check") });
      expect(await insertar({ padron: "3", padron_norm: "3", nomenclatura: "3-1" })).toMatchObject({ ok: false, error: expect.stringContaining("concesiones_nomenclatura_par_check") });
      expect(await insertar({ padron: "4", padron_norm: "4", seccion: " I" })).toMatchObject({ ok: false, error: expect.stringContaining("concesiones_seccion_check") });
      expect(await insertar({ padron: "5", padron_norm: "5", ultimo_vencimiento: "1949-12-31" })).toMatchObject({ ok: false, error: expect.stringContaining("concesiones_ultimo_vencimiento_check") });
      expect(await insertar({ padron: "1b", padron_norm: "1" })).toMatchObject({ ok: false, error: expect.stringContaining("concesiones_padron_norm_activa_key") });
      // La app no borra: la baja es activa = false.
      expect(await intentar(c, "DELETE FROM concesiones")).toMatchObject({ ok: false, codigo: "42501" });
    });
  });

  it("las búsquedas son solo inserción y se purgan a los 7 días", async () => {
    await enTransaccion("app", async (c) => {
      await fijarActor(c, SISTEMA);
      await c.query("INSERT INTO auditoria.busquedas_concesion (ip, resultado) VALUES ('198.51.100.9', 'encontrada')");
      expect(await intentar(c, "UPDATE auditoria.busquedas_concesion SET resultado = 'bloqueada'")).toMatchObject({ ok: false });
      expect(await intentar(c, "DELETE FROM auditoria.busquedas_concesion")).toMatchObject({ ok: false, error: expect.stringContaining("más de 7 días") });
      expect(await intentar(c, "INSERT INTO auditoria.busquedas_concesion (resultado) VALUES ('otra')")).toMatchObject({ ok: false });
      const r = await c.query<{ n: number }>("SELECT public.f_purgar_busquedas_concesion() AS n");
      expect(r.rows[0]!.n).toBe(0);
    });
    expect(await tareaPurgarBusquedasConcesion(prisma)).toMatchObject({ borradas: expect.any(Number) });
  });
});
