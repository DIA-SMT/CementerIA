import { readdir } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { conPg } from "./helper";

// Si este test falla, el arnés o las migraciones están rotos: el resto de la
// batería no tiene sentido hasta arreglarlo.

const TABLAS_ESPERADAS = [
  "auditoria.accesos",
  // 30/11/2026 (*_concesiones): las búsquedas del simulador.
  "auditoria.busquedas_concesion",
  "auditoria.cambios",
  // 02/11/2026 (*_migue): el registro de lo que le preguntan a Migue.
  "auditoria.consultas_migue",
  // 28/10/2026 (*_consulta_publica): los intentos fallidos de la consulta pública.
  "auditoria.intentos_consulta",
  "public.areas",
  // 26/10/2026 (*_avisos): los avisos en el sistema.
  "public.avisos",
  "public.avisos_corridas",
  "public.avisos_preferencias",
  "public.cementerios",
  // 30/11/2026 (*_concesiones): el registro del simulador de la renovación.
  "public.concesiones",
  // 02/11/2026 (*_migue): los contadores de los topes de Migue.
  "public.consumo_migue",
  "public.expediente_personas",
  "public.expedientes",
  "public.feriados",
  "public.feriados_anios",
  "public.movimientos",
  "public.plantillas",
  // 28/10/2026 (*_sitio_publico): el contenido de la página pública.
  "public.sitio_cementerios",
  "public.sitio_contacto",
  // 30/10/2026 (*_sitio_fotos): las fotos propias del sitio.
  "public.sitio_fotos",
  "public.sitio_novedades",
  // 23/12/2026 (*_sitio_patrimonio): las fichas de cada cementerio.
  "public.sitio_patrimonio",
  "public.sitio_preguntas",
  "public.sitio_recorrido_fechas",
  "public.sitio_recorridos",
  "public.tipos_monumento",
  "public.tipos_tramite",
  "public.usuarios",
];

describe("humo: la base efímera quedó como en producción", () => {
  it("aplicó todas las migraciones, tiene las 29 tablas y todas son de cementeria_owner", async () => {
    const carpetas = (await readdir(path.join(process.cwd(), "prisma", "migrations"), { withFileTypes: true }))
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort();

    await conPg("owner", async (c) => {
      const migraciones = await c.query<{ migration_name: string }>(
        `SELECT migration_name FROM _prisma_migrations
          WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL
          ORDER BY migration_name`,
      );
      expect(migraciones.rows.map((f) => f.migration_name)).toEqual(carpetas);

      const tablas = await c.query<{ tabla: string; dueno: string }>(
        `SELECT schemaname || '.' || tablename AS tabla, tableowner AS dueno
           FROM pg_tables
          WHERE schemaname IN ('public', 'auditoria')
          ORDER BY 1`,
      );
      const dominio = tablas.rows.map((f) => f.tabla).filter((t) => t !== "public._prisma_migrations");
      expect(dominio).toEqual(TABLAS_ESPERADAS);

      // Sección 2: todas, incluida _prisma_migrations, a nombre del owner.
      const ajenas = tablas.rows.filter((f) => f.dueno !== "cementeria_owner");
      expect(ajenas).toEqual([]);
    });
  });
});
