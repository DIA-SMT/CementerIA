import { isIP } from "node:net";
import { isDeepStrictEqual } from "node:util";
import type { Prisma } from "@/generated/prisma/client";
import type { Transaccion } from "@/lib/db/crear-cliente";
import { SISTEMA_ID } from "@/lib/auth/ingreso";
import { fechaDesdeDb, fechaParaDb, type FechaISO } from "@/lib/fechas";
import { ErrorDominio, errorValidacion, limpiarMotivo, type ErrorCampo } from "../expedientes/errores";
import type { Escritor } from "../expedientes/dependencias";
import { exigirPermiso, type UsuarioPermisos } from "../permisos";
import { normalizarBusqueda, type BuscarPor, type ConcesionPublica, type ResultadoBusquedaConcesion } from "../publico/concesiones";
import { leerCsvConcesiones, leerFilaConcesion, type DatosConcesion, type ErrorCsv } from "./validacion";

/**
 * El registro de concesiones (30/11/2026; migración *_concesiones;
 * docs/fuentes/README.md, "Renovación online"): lo que usa el simulador de la
 * renovación para buscar por padrón o nomenclatura hasta que esté el enlace de
 * consulta de la DIM.
 *
 * - **Quién lo carga:** la Dirección y el admin (permiso `editar_concesiones`),
 *   desde /admin/concesiones: de a una o con un CSV.
 * - **Qué guarda:** padrón, nomenclatura, ubicación y último vencimiento.
 *   Nada del titular: la búsqueda es pública.
 * - **Por ahora** es del Cementerio Jardín y de sepulturas, lo único que
 *   calcula el simulador.
 * - Cada escritura va con `conActor()`: el trigger `auditar_cambio` la deja en
 *   auditoria.cambios. No hay DELETE: la baja es `activa = false`.
 * - **La búsqueda pública** cuenta cada búsqueda en
 *   auditoria.busquedas_concesion (solo la IP y el resultado) y frena a las
 *   `MAXIMO_BUSQUEDAS_IP` por IP en `VENTANA_MINUTOS`: el padrón es un
 *   número correlativo y sin límite se recorrería entero.
 */

export const CEMENTERIO_REGISTRO = "JARDIN_NORTE";
export const MONUMENTO_REGISTRO = "SEPULTURA";
export const POR_PAGINA_CONCESIONES = 50;
export const MAXIMO_BUSQUEDAS_IP = 30;
export const VENTANA_MINUTOS = 15;
export const MENSAJE_LIMITE_BUSQUEDAS = `Hiciste muchas búsquedas seguidas. Esperá ${VENTANA_MINUTOS} minutos y volvé a probar, o escribí la sección y el vencimiento a mano.`;

type MetodosDeLectura = "findUnique" | "findFirst" | "findMany" | "count";
type SoloLectura<D> = Pick<D, Extract<keyof D, MetodosDeLectura>>;

export interface LectorConcesiones {
  concesion: SoloLectura<Transaccion["concesion"]>;
  cementerio: SoloLectura<Transaccion["cementerio"]>;
  tipoMonumento: SoloLectura<Transaccion["tipoMonumento"]>;
  $queryRaw: Transaccion["$queryRaw"];
}

export interface DependenciasConcesiones {
  leer: LectorConcesiones;
  /** `conActor()`. */
  escribir: Escritor;
}

// ---------------------------------------------------------------------------
// Lectura para la pantalla
// ---------------------------------------------------------------------------

export interface FilaConcesion extends Omit<DatosConcesion, "padronNorm" | "nomenclaturaNorm"> {
  id: number;
  activa: boolean;
  actualizadoEn: Date;
}

export interface FiltroConcesiones {
  /** Padrón, nomenclatura o sección. */
  q?: string;
  /** Las dadas de baja en vez de las activas. */
  bajas?: boolean;
  pagina?: number;
}

export interface ListadoConcesiones {
  filas: FilaConcesion[];
  total: number;
  pagina: number;
  paginas: number;
  /** Cuántas activas hay en total (sin el filtro). */
  activas: number;
}

const SELECCION = {
  id: true,
  padron: true,
  nomenclatura: true,
  seccion: true,
  lote: true,
  numero: true,
  ultimoVencimiento: true,
  activa: true,
  actualizadoEn: true,
} as const;

function fila(c: {
  id: number;
  padron: string;
  nomenclatura: string | null;
  seccion: string;
  lote: string;
  numero: string | null;
  ultimoVencimiento: Date;
  activa: boolean;
  actualizadoEn: Date;
}): FilaConcesion {
  return { ...c, ultimoVencimiento: fechaDesdeDb(c.ultimoVencimiento) };
}

/** El `where` del filtro: el texto se busca como padrón, como nomenclatura y como sección. */
function dondeFiltro(filtro: FiltroConcesiones): Prisma.ConcesionWhereInput {
  const q = filtro.q?.trim().slice(0, 60) ?? "";
  const activa = !filtro.bajas;
  if (!q) return { activa };
  const o: Prisma.ConcesionWhereInput[] = [];
  const padron = normalizarBusqueda("padron", q);
  if (padron) o.push({ padronNorm: { startsWith: padron } });
  const nomenclatura = normalizarBusqueda("nomenclatura", q);
  if (nomenclatura) o.push({ nomenclaturaNorm: { startsWith: nomenclatura } });
  o.push({ seccion: q.toUpperCase() });
  return { activa, OR: o };
}

export async function listarConcesiones(deps: DependenciasConcesiones, usuario: UsuarioPermisos, filtro: FiltroConcesiones = {}): Promise<ListadoConcesiones> {
  exigirPermiso("editar_concesiones", null, usuario);
  const where = dondeFiltro(filtro);
  const [total, activas] = await Promise.all([deps.leer.concesion.count({ where }), deps.leer.concesion.count({ where: { activa: true } })]);
  const paginas = Math.max(1, Math.ceil(total / POR_PAGINA_CONCESIONES));
  const pagina = Math.min(Math.max(1, Math.trunc(filtro.pagina ?? 1)), paginas);
  const filas = await deps.leer.concesion.findMany({
    where,
    select: SELECCION,
    orderBy: [{ seccion: "asc" }, { lote: "asc" }, { numero: "asc" }, { id: "asc" }],
    skip: (pagina - 1) * POR_PAGINA_CONCESIONES,
    take: POR_PAGINA_CONCESIONES,
  });
  return { filas: filas.map(fila), total, pagina, paginas, activas };
}

// ---------------------------------------------------------------------------
// Escrituras
// ---------------------------------------------------------------------------

export interface ResultadoConcesion {
  id: number;
  creada: boolean;
  /** No había nada que cambiar: no se escribió. */
  repetido: boolean;
}

/** El cementerio y el monumento del registro. Si faltan en el catálogo, no se puede cargar nada. */
async function destino(tx: Pick<LectorConcesiones, "cementerio" | "tipoMonumento">): Promise<{ cementerioId: number; tipoMonumentoId: number }> {
  const [c, m] = await Promise.all([
    tx.cementerio.findUnique({ where: { codigo: CEMENTERIO_REGISTRO }, select: { id: true } }),
    tx.tipoMonumento.findUnique({ where: { codigo: MONUMENTO_REGISTRO }, select: { id: true } }),
  ]);
  if (!c || !m) throw new ErrorDominio("configuracion_incompleta", "Falta el Cementerio Jardín o el tipo de monumento Sepultura en los catálogos.");
  return { cementerioId: c.id, tipoMonumentoId: m.id };
}

function columnas(d: DatosConcesion) {
  return {
    padron: d.padron,
    padronNorm: d.padronNorm,
    nomenclatura: d.nomenclatura,
    nomenclaturaNorm: d.nomenclaturaNorm,
    seccion: d.seccion,
    lote: d.lote,
    numero: d.numero,
    ultimoVencimiento: fechaParaDb(d.ultimoVencimiento),
  };
}

/** Si otra concesión activa ya tiene ese padrón o esa nomenclatura. */
async function choques(tx: Pick<LectorConcesiones, "concesion">, d: DatosConcesion, id: number | null): Promise<ErrorCampo[]> {
  const otras = await tx.concesion.findMany({
    where: {
      activa: true,
      ...(id !== null ? { id: { not: id } } : {}),
      OR: [{ padronNorm: d.padronNorm }, ...(d.nomenclaturaNorm ? [{ nomenclaturaNorm: d.nomenclaturaNorm }] : [])],
    },
    select: { padronNorm: true, nomenclaturaNorm: true, seccion: true, lote: true },
  });
  const errores: ErrorCampo[] = [];
  const p = otras.find((o) => o.padronNorm === d.padronNorm);
  if (p) errores.push({ ruta: "padron", mensaje: `Ya hay una concesión con ese padrón (sección ${p.seccion}, lote ${p.lote})` });
  const n = d.nomenclaturaNorm ? otras.find((o) => o.nomenclaturaNorm === d.nomenclaturaNorm) : undefined;
  if (n) errores.push({ ruta: "nomenclatura", mensaje: `Ya hay una concesión con esa nomenclatura (sección ${n.seccion}, lote ${n.lote})` });
  return errores;
}

/**
 * Alta (sin `id`) o modificación de una concesión.
 *
 * @throws ErrorDominio `validacion` (también si el padrón o la nomenclatura ya
 *   son de otra activa), `no_encontrado`, `configuracion_incompleta`
 */
export async function guardarConcesion(deps: DependenciasConcesiones, usuario: UsuarioPermisos, entrada: unknown, motivo: string | null = null): Promise<ResultadoConcesion> {
  exigirPermiso("editar_concesiones", null, usuario);
  const valores = (typeof entrada === "object" && entrada !== null ? entrada : {}) as Record<string, unknown>;
  const id = typeof valores.id === "number" && Number.isSafeInteger(valores.id) && valores.id > 0 ? valores.id : null;
  const r = leerFilaConcesion(valores);
  if (!r.ok) throw errorValidacion(r.errores);
  const datos = columnas(r.datos);

  return deps.escribir(usuario.id, limpiarMotivo(motivo), async (tx) => {
    const errores = await choques(tx, r.datos, id);
    if (errores.length > 0) throw errorValidacion(errores);
    if (id !== null) {
      const actual = await tx.concesion.findUnique({ where: { id } });
      if (!actual) throw new ErrorDominio("no_encontrado", "No existe esa concesión: puede que otra persona la haya quitado. Recargá la página.");
      if (!actual.activa) throw new ErrorDominio("estado_no_admite", "Esa concesión está dada de baja: cargala de nuevo.");
      const sinCambios = Object.entries(datos).every(([k, v]) => isDeepStrictEqual((actual as Record<string, unknown>)[k], v));
      if (sinCambios) return { id, creada: false, repetido: true };
      await tx.concesion.update({ where: { id }, data: datos });
      return { id, creada: false, repetido: false };
    }
    const c = await tx.concesion.create({ data: { ...(await destino(tx)), ...datos }, select: { id: true } });
    return { id: c.id, creada: true, repetido: false };
  });
}

/**
 * La baja de una concesión (`activa = false`): deja de aparecer en la
 * búsqueda y su padrón queda libre para cargarla de nuevo.
 *
 * @throws ErrorDominio `no_encontrado`
 */
export async function bajaConcesion(deps: DependenciasConcesiones, usuario: UsuarioPermisos, id: number, motivo: string | null = null): Promise<ResultadoConcesion> {
  exigirPermiso("editar_concesiones", null, usuario);
  return deps.escribir(usuario.id, limpiarMotivo(motivo), async (tx) => {
    const actual = await tx.concesion.findUnique({ where: { id }, select: { activa: true } });
    if (!actual) throw new ErrorDominio("no_encontrado", "No existe esa concesión: puede que otra persona la haya quitado. Recargá la página.");
    if (!actual.activa) return { id, creada: false, repetido: true };
    await tx.concesion.update({ where: { id }, data: { activa: false } });
    return { id, creada: false, repetido: false };
  });
}

export type ResultadoImportacion =
  | { ok: true; creadas: number; actualizadas: number; iguales: number }
  | { ok: false; errores: ErrorCsv[] };

/**
 * Carga un CSV (ver `leerCsvConcesiones`): por padrón, la que ya está activa se
 * actualiza y la que no, se da de alta. Todo o nada: si una fila tiene un
 * error, o su nomenclatura es de otra concesión, no se escribe ninguna y
 * vuelven los errores con su línea.
 */
export async function importarConcesiones(deps: DependenciasConcesiones, usuario: UsuarioPermisos, contenido: string, motivo: string | null = null): Promise<ResultadoImportacion> {
  exigirPermiso("editar_concesiones", null, usuario);
  const leido = leerCsvConcesiones(contenido);
  if (!leido.ok) return leido;

  return deps.escribir(usuario.id, limpiarMotivo(motivo) ?? "Importación de concesiones (CSV)", async (tx) => {
    const padrones = leido.filas.map((f) => f.datos.padronNorm);
    const nomenclaturas = leido.filas.flatMap((f) => (f.datos.nomenclaturaNorm ? [f.datos.nomenclaturaNorm] : []));
    const existentes = await tx.concesion.findMany({
      where: { activa: true, OR: [{ padronNorm: { in: padrones } }, { nomenclaturaNorm: { in: nomenclaturas } }] },
    });
    const porPadron = new Map(existentes.map((e) => [e.padronNorm, e]));
    const duenoNomenclatura = new Map(existentes.flatMap((e) => (e.nomenclaturaNorm ? [[e.nomenclaturaNorm, e.padronNorm] as const] : [])));

    const errores: ErrorCsv[] = [];
    const nuevas: DatosConcesion[] = [];
    const cambiadas: Array<{ id: number; d: DatosConcesion }> = [];
    let iguales = 0;
    for (const { linea, datos } of leido.filas) {
      const dueno = datos.nomenclaturaNorm ? duenoNomenclatura.get(datos.nomenclaturaNorm) : undefined;
      if (dueno !== undefined && dueno !== datos.padronNorm) {
        errores.push({ linea, mensaje: `La nomenclatura ${datos.nomenclatura} ya es de la concesión con padrón ${dueno}` });
        continue;
      }
      const actual = porPadron.get(datos.padronNorm);
      if (!actual) {
        nuevas.push(datos);
        continue;
      }
      const cols = columnas(datos);
      const igual = Object.entries(cols).every(([k, v]) => isDeepStrictEqual((actual as Record<string, unknown>)[k], v));
      if (igual) iguales++;
      else cambiadas.push({ id: actual.id, d: datos });
    }
    if (errores.length > 0) return { ok: false, errores };

    if (nuevas.length > 0) {
      const d = await destino(tx);
      await tx.concesion.createMany({ data: nuevas.map((n) => ({ ...d, ...columnas(n) })) });
    }
    // Las modificaciones en un solo UPDATE por tanda: una por fila tardaría
    // demasiado con miles de filas (y el trigger audita cada una igual).
    for (let i = 0; i < cambiadas.length; i += 1000) {
      const tanda = cambiadas.slice(i, i + 1000);
      await tx.$executeRaw`
        UPDATE public.concesiones AS c
           SET padron = d.padron, nomenclatura = d.nomenclatura, nomenclatura_norm = d.nomenclatura_norm,
               seccion = d.seccion, lote = d.lote, numero = d.numero, ultimo_vencimiento = d.ultimo_vencimiento::date,
               actualizado_en = now()
          FROM unnest(
                 ${tanda.map((t) => t.id)}::int[], ${tanda.map((t) => t.d.padron)}::text[],
                 ${tanda.map((t) => t.d.nomenclatura)}::text[], ${tanda.map((t) => t.d.nomenclaturaNorm)}::text[],
                 ${tanda.map((t) => t.d.seccion)}::text[], ${tanda.map((t) => t.d.lote)}::text[],
                 ${tanda.map((t) => t.d.numero)}::text[], ${tanda.map((t) => t.d.ultimoVencimiento)}::text[]
               ) AS d(id, padron, nomenclatura, nomenclatura_norm, seccion, lote, numero, ultimo_vencimiento)
         WHERE c.id = d.id`;
    }
    return { ok: true, creadas: nuevas.length, actualizadas: cambiadas.length, iguales };
  });
}

// ---------------------------------------------------------------------------
// La búsqueda pública
// ---------------------------------------------------------------------------

async function contarBusquedas(leer: Pick<LectorConcesiones, "$queryRaw">, ip: string): Promise<number> {
  const [f] = await leer.$queryRaw<Array<{ n: number }>>`
    SELECT count(*)::int AS n FROM auditoria.busquedas_concesion
     WHERE ip = ${ip}::inet AND en > now() - make_interval(mins => ${VENTANA_MINUTOS}::int)`;
  return Number(f?.n ?? 0);
}

function registrarBusqueda(deps: DependenciasConcesiones, ip: string | null, resultado: "encontrada" | "no_encontrada" | "bloqueada"): Promise<unknown> {
  return deps.escribir(SISTEMA_ID, "Simulador de la renovación", (tx) => tx.busquedaConcesion.create({ data: { ip, resultado } }));
}

/**
 * La búsqueda del simulador (sin sesión): por padrón o nomenclatura, entre las
 * activas. Devuelve solo `ConcesionPublica`. Sin IP (no vino X-Real-IP), no
 * hay límite por IP, como en la consulta del trámite.
 */
export async function buscarConcesionPublica(deps: DependenciasConcesiones, por: BuscarPor, valor: string, ip: string | null): Promise<ResultadoBusquedaConcesion> {
  const ipValida = ip && isIP(ip) !== 0 ? ip : null;
  if (ipValida && (await contarBusquedas(deps.leer, ipValida)) >= MAXIMO_BUSQUEDAS_IP) {
    await registrarBusqueda(deps, ipValida, "bloqueada");
    return { ok: false, motivo: "limite", mensaje: MENSAJE_LIMITE_BUSQUEDAS };
  }
  const buscado = normalizarBusqueda(por, valor.slice(0, 60));
  const c = buscado
    ? await deps.leer.concesion.findFirst({
        where: { activa: true, ...(por === "padron" ? { padronNorm: buscado } : { nomenclaturaNorm: buscado }) },
        select: {
          padron: true,
          nomenclatura: true,
          seccion: true,
          lote: true,
          numero: true,
          ultimoVencimiento: true,
          cementerio: { select: { nombre: true } },
          tipoMonumento: { select: { nombre: true } },
        },
      })
    : null;
  await registrarBusqueda(deps, ipValida, c ? "encontrada" : "no_encontrada");
  if (!c) return { ok: false, motivo: "no_encontrada" };
  const concesion: ConcesionPublica = {
    padron: c.padron,
    nomenclatura: c.nomenclatura ?? "",
    cementerio: c.cementerio.nombre,
    seccion: c.seccion,
    lote: c.lote,
    numero: c.numero ?? "",
    monumento: c.tipoMonumento.nombre,
    ultimoVencimiento: fechaDesdeDb(c.ultimoVencimiento) as FechaISO,
  };
  return { ok: true, concesion };
}

export function crearServicioConcesiones(deps: DependenciasConcesiones) {
  return {
    listar: (usuario: UsuarioPermisos, filtro?: FiltroConcesiones) => listarConcesiones(deps, usuario, filtro),
    guardar: (usuario: UsuarioPermisos, entrada: unknown, motivo?: string | null) => guardarConcesion(deps, usuario, entrada, motivo ?? null),
    baja: (usuario: UsuarioPermisos, id: number, motivo?: string | null) => bajaConcesion(deps, usuario, id, motivo ?? null),
    importar: (usuario: UsuarioPermisos, contenido: string, motivo?: string | null) => importarConcesiones(deps, usuario, contenido, motivo ?? null),
    buscarPublica: (por: BuscarPor, valor: string, ip: string | null) => buscarConcesionPublica(deps, por, valor, ip),
  };
}

export type ServicioConcesiones = ReturnType<typeof crearServicioConcesiones>;
