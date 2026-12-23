import { z } from "zod";
import { errorValidacion } from "../expedientes/errores";
import { esFechaValida, type FechaISO } from "@/lib/fechas";

/**
 * El contenido de la página pública (28/10/2026; docs/api-dominio.md, sección
 * 25): lo que valida la administración antes de guardar, puro y sin base. Los
 * mismos largos y las mismas URLs los repiten los CHECKs de la migración
 * *_sitio_publico: si se cambia uno, cambiar el otro.
 *
 * Todo es texto plano. La página lo muestra escapado (React), así que un `<b>`
 * o un `**` se ve tal cual: no hay HTML ni Markdown del usuario. Lo que se
 * controla acá es la forma: una línea sin caracteres de control, o párrafos con
 * saltos de línea; sin espacios de más; vacío es NULL ("no se muestra").
 */

// ---------------------------------------------------------------------------
// Largos (los de los CHECKs)
// ---------------------------------------------------------------------------

export const LARGOS = {
  domicilio: 160,
  descripcionCementerio: 400,
  queTiene: 200,
  horario: 120,
  horarioEspecial: 160,
  nombreRecorrido: 120,
  descripcionRecorrido: 600,
  diasHora: 120,
  duracion: 60,
  puntoEncuentro: 160,
  cupo: 60,
  inscripcion: 300,
  notaFecha: 120,
  tituloNovedad: 100,
  textoNovedad: 400,
  horarioContacto: 160,
  telefono: 80,
  correo: 120,
  pregunta: 160,
  respuesta: 800,
  url: 500,
  // Fotos subidas (30/10/2026, *_sitio_fotos).
  altFoto: 200,
  creditoFoto: 200,
  // Patrimonio (23/12/2026, *_sitio_patrimonio).
  nombrePatrimonio: 120,
  detallePatrimonio: 160,
  textoPatrimonio: 6000,
  ubicacionPatrimonio: 160,
} as const;

/** El texto alternativo de una foto subida: al menos esto (que diga qué se ve). */
export const MINIMO_ALT_FOTO = 5;

/** Como máximo, cuántas fechas próximas de recorridos muestra la página. */
export const MAXIMO_FECHAS_PROXIMAS = 6;

// ---------------------------------------------------------------------------
// Fotos: una lista cerrada de las imágenes de public/assets/cementeria
// ---------------------------------------------------------------------------

export interface FotoSitio {
  clave: string;
  /** Para el selector de la administración. */
  etiqueta: string;
  /** El texto alternativo en la página (son ilustrativas, y lo dice). */
  alt: string;
  chica: string;
  grande: string;
  anchoGrande: number;
  altoGrande: number;
}

/**
 * Las fotos ilustrativas que se pueden elegir para un cementerio o un
 * recorrido, además de las que sube la Dirección (30/10/2026, pestaña Fotos:
 * ./fotos.ts). Están en public/assets/cementeria con su versión de 960 px.
 * Son imágenes conceptuales generadas con IA (public/assets/cementeria/LEEME.md),
 * no fotos de un cementerio en particular: el `alt` dice "ilustrativa".
 *
 * Las claves son las del CHECK de la migración *_sitio_publico y no cambian
 * (las guardadas en la base siguen valiendo): desde el kit institucional del
 * 30/10/2026 apuntan a los archivos del kit, que son las mismas imágenes.
 * Sumar otra (las nuevas del kit) necesita una migración que amplíe el CHECK.
 */
export const FOTOS_SITIO: readonly FotoSitio[] = [
  {
    clave: "panoramica",
    etiqueta: "Panorámica con cipreses",
    alt: "Paseo de mausoleos con cipreses y cielo despejado (foto ilustrativa)",
    chica: "/assets/cementeria/hero-landing-960.webp",
    grande: "/assets/cementeria/hero-landing.webp",
    anchoGrande: 1916,
    altoGrande: 821,
  },
  {
    clave: "avenida-azul",
    etiqueta: "Avenida de mausoleos",
    alt: "Avenida de mausoleos (foto ilustrativa)",
    chica: "/assets/cementeria/banner-patrimonio-960.webp",
    grande: "/assets/cementeria/banner-patrimonio.webp",
    anchoGrande: 1672,
    altoGrande: 941,
  },
  {
    clave: "avenida-memorial",
    etiqueta: "Avenida memorial",
    alt: "Avenida arbolada entre monumentos (foto ilustrativa)",
    chica: "/assets/cementeria/hero-dashboard-960.webp",
    grande: "/assets/cementeria/hero-dashboard.webp",
    anchoGrande: 1672,
    altoGrande: 941,
  },
  {
    clave: "ingreso-paseo-sereno",
    etiqueta: "Ingreso con paseo arbolado",
    alt: "Ingreso con paseo arbolado (foto ilustrativa)",
    chica: "/assets/cementeria/login-patrimonio-960.webp",
    grande: "/assets/cementeria/login-patrimonio.webp",
    anchoGrande: 1672,
    altoGrande: 941,
  },
  {
    clave: "parque-memorial",
    etiqueta: "Cementerio parque",
    alt: "Cementerio parque con césped y árboles (foto ilustrativa)",
    chica: "/assets/cementeria/feature-ambiental-960.webp",
    grande: "/assets/cementeria/feature-ambiental.webp",
    anchoGrande: 1672,
    altoGrande: 941,
  },
];

export const CLAVES_FOTO = FOTOS_SITIO.map((f) => f.clave);

export function fotoSitio(clave: string | null | undefined): FotoSitio | null {
  return FOTOS_SITIO.find((f) => f.clave === clave) ?? null;
}

// ---------------------------------------------------------------------------
// URLs
// ---------------------------------------------------------------------------

/** Caracteres que no van en una URL guardada (los mismos del CHECK). */
const RE_URL_PROHIBIDOS = /[\s\p{Cc}"'<>\\]/u;

function analizarHttps(valor: string): URL | null {
  if (valor.length > LARGOS.url || RE_URL_PROHIBIDOS.test(valor) || !/^https:\/\//i.test(valor)) return null;
  let url: URL;
  try {
    url = new URL(valor);
  } catch {
    return null;
  }
  // Sin usuario, contraseña ni puerto: el host que se ve es el host al que va.
  if (url.protocol !== "https:" || url.username !== "" || url.password !== "" || url.port !== "") return null;
  return url;
}

/**
 * Un enlace "Cómo llegar": https de Google Maps (`google.com/maps…`,
 * `maps.app.goo.gl/…`) o de OpenStreetMap. Nada de otros hosts ni de
 * `javascript:`. El texto tiene que empezar exactamente así (el CHECK lo mira
 * igual): `https://www.google.com/maps/place/...`.
 */
export function esUrlMapa(valor: string): boolean {
  const url = analizarHttps(valor);
  if (!url) return false;
  const host = url.hostname.toLowerCase();
  // Lo que se escribió, no lo que el navegador normaliza (mayúsculas, puntos de más).
  const texto = valor.slice("https://".length);
  if (host === "google.com" || host === "www.google.com") return /^(www\.)?google\.com\/maps([/?#]|$)/.test(texto);
  if (host === "maps.app.goo.gl") return /^maps\.app\.goo\.gl\/./.test(texto);
  if (host === "openstreetmap.org" || host === "www.openstreetmap.org") return /^(www\.)?openstreetmap\.org([/?#]|$)/.test(texto);
  return false;
}

/** Un enlace https cualquiera (el de inscripción a un recorrido): con dominio, sin usuario ni puerto. */
export function esUrlHttps(valor: string): boolean {
  const url = analizarHttps(valor);
  if (!url) return false;
  return /^https:\/\/[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+([/?#]|$)/.test(valor);
}

/** Un correo con forma de correo (el CHECK de sitio_contacto). */
export function esCorreo(valor: string): boolean {
  return valor.length >= 3 && valor.length <= LARGOS.correo && /^[^\s\p{Cc}@<>"']+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/u.test(valor);
}

// ---------------------------------------------------------------------------
// Textos
// ---------------------------------------------------------------------------

/** Control que no es espacio en blanco: lo que no puede quedar después de limpiar. */
const RE_CONTROL = /\p{Cc}/u;

/** Una línea: todos los espacios (también saltos de línea) como uno solo, sin bordes. Vacía, `null`. */
export function limpiarLinea(valor: string | null | undefined): string | null {
  const t = (valor ?? "").replace(/\s+/g, " ").trim();
  return t === "" ? null : t;
}

/**
 * Uno o más párrafos: saltos de línea `\n` (sin `\r`), sin espacios al final de
 * cada renglón ni más de una línea en blanco seguida, sin bordes. Vacío, `null`.
 */
export function limpiarParrafos(valor: string | null | undefined): string | null {
  const t = (valor ?? "")
    .replace(/\r\n?/g, "\n")
    .split("\n")
    .map((l) => l.replace(/[^\S\n]+/g, " ").trim())
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t === "" ? null : t;
}

/** Una línea opcional de hasta `max` caracteres. */
function linea(max: number) {
  return z
    .string()
    .nullish()
    .transform(limpiarLinea)
    .refine((v) => v === null || !RE_CONTROL.test(v), "Tiene caracteres que no se pueden mostrar")
    .refine((v) => v === null || v.length <= max, `Hasta ${max} caracteres`);
}

/** Una línea obligatoria. */
function lineaObligatoria(max: number, falta: string) {
  return linea(max).refine((v): v is string => v !== null, falta).transform((v) => v as string);
}

/** Párrafos opcionales de hasta `max` caracteres. */
function parrafos(max: number) {
  return z
    .string()
    .nullish()
    .transform(limpiarParrafos)
    .refine((v) => v === null || !RE_CONTROL.test(v.replaceAll("\n", "")), "Tiene caracteres que no se pueden mostrar")
    .refine((v) => v === null || v.length <= max, `Hasta ${max} caracteres`);
}

function parrafosObligatorios(max: number, falta: string) {
  return parrafos(max).refine((v): v is string => v !== null, falta).transform((v) => v as string);
}

const UrlMapa = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim() || null)
  .refine((v) => v === null || esUrlMapa(v), "Pegá el enlace https de Google Maps (google.com/maps o maps.app.goo.gl) o de OpenStreetMap");

const UrlHttps = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim() || null)
  .refine((v) => v === null || esUrlHttps(v), "Tiene que ser un enlace que empiece con https://");

const Foto = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim() || null)
  .refine((v) => v === null || CLAVES_FOTO.includes(v), "Elegí una de las fotos de la lista");

/** Un uuid (el id de una foto subida), como lo escribe la base: minúsculas. */
export const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

const FotoId = z
  .string()
  .nullish()
  .transform((v) => (v ?? "").trim().toLowerCase() || null)
  .refine((v) => v === null || RE_UUID.test(v), "Elegí una de las fotos de la lista");

/** O una ilustrativa del kit (`foto`) o una subida (`fotoId`): nunca las dos (también CHECK). */
function unaSolaFoto(d: { foto: string | null; fotoId: string | null }, ctx: z.RefinementCtx): void {
  if (d.foto !== null && d.fotoId !== null) ctx.addIssue({ code: "custom", path: ["foto"], message: "Elegí una sola foto" });
}

const Orden = z.int("Un número entero").min(0, "0 o más").max(999, "Hasta 999");
const Id = z.int().positive();
const Fecha = z
  .string("Elegí la fecha")
  .transform((v) => v.trim())
  .refine((v) => esFechaValida(v), "Elegí una fecha válida");

// ---------------------------------------------------------------------------
// Entradas
// ---------------------------------------------------------------------------

export const EntradaCementerioSitio = z.object({
  cementerioId: Id,
  visible: z.boolean(),
  domicilio: linea(LARGOS.domicilio),
  mapaUrl: UrlMapa,
  descripcion: parrafos(LARGOS.descripcionCementerio),
  queTiene: linea(LARGOS.queTiene),
  horarioSemana: linea(LARGOS.horario),
  horarioFinDeSemana: linea(LARGOS.horario),
  horarioEspecial: linea(LARGOS.horarioEspecial),
  foto: Foto,
  fotoId: FotoId,
}).superRefine(unaSolaFoto);
export type EntradaCementerioSitio = z.input<typeof EntradaCementerioSitio>;
export type DatosCementerioSitio = z.output<typeof EntradaCementerioSitio>;

export const EntradaRecorrido = z.object({
  id: Id.nullish(),
  nombre: lineaObligatoria(LARGOS.nombreRecorrido, "Escribí el nombre del recorrido"),
  descripcion: parrafos(LARGOS.descripcionRecorrido),
  cementerioId: Id.nullish().transform((v) => v ?? null),
  diasHora: linea(LARGOS.diasHora),
  duracion: linea(LARGOS.duracion),
  puntoEncuentro: linea(LARGOS.puntoEncuentro),
  cupo: linea(LARGOS.cupo),
  inscripcion: parrafos(LARGOS.inscripcion),
  inscripcionUrl: UrlHttps,
  foto: Foto,
  fotoId: FotoId,
  activo: z.boolean(),
  orden: Orden,
}).superRefine(unaSolaFoto);
export type EntradaRecorrido = z.input<typeof EntradaRecorrido>;

export const EntradaFechaRecorrido = z.object({
  recorridoId: Id,
  /** `datetime-local` ("2026-11-14T10:00"), hora de Tucumán. */
  fecha: z.string("Elegí la fecha y la hora").max(40),
  nota: linea(LARGOS.notaFecha),
});
export type EntradaFechaRecorrido = z.input<typeof EntradaFechaRecorrido>;

export const EntradaNovedad = z
  .object({
    id: Id.nullish(),
    titulo: lineaObligatoria(LARGOS.tituloNovedad, "Escribí el título"),
    texto: parrafosObligatorios(LARGOS.textoNovedad, "Escribí el texto"),
    desde: Fecha,
    hasta: Fecha,
    activa: z.boolean(),
  })
  .superRefine((d, ctx) => {
    if (esFechaValida(d.desde) && esFechaValida(d.hasta) && d.hasta < d.desde) {
      ctx.addIssue({ code: "custom", path: ["hasta"], message: "Tiene que ser el mismo día que «Desde» o después" });
    }
  });
export type EntradaNovedad = z.input<typeof EntradaNovedad>;

export const EntradaContacto = z.object({
  domicilio: linea(LARGOS.domicilio),
  horario: linea(LARGOS.horarioContacto),
  telefono: linea(LARGOS.telefono),
  correo: z
    .string()
    .nullish()
    .transform((v) => (v ?? "").trim() || null)
    .refine((v) => v === null || esCorreo(v), "Escribí un correo válido (nombre@dominio)"),
  mapaUrl: UrlMapa,
});
export type EntradaContacto = z.input<typeof EntradaContacto>;
export type DatosContacto = z.output<typeof EntradaContacto>;

export const EntradaPregunta = z.object({
  id: Id.nullish(),
  pregunta: lineaObligatoria(LARGOS.pregunta, "Escribí la pregunta"),
  respuesta: parrafosObligatorios(LARGOS.respuesta, "Escribí la respuesta"),
  orden: Orden,
  activa: z.boolean(),
});
export type EntradaPregunta = z.input<typeof EntradaPregunta>;

// Patrimonio de un cementerio (23/12/2026; docs/api-dominio.md, sección 25.8)

/** Las categorías de una ficha (las del CHECK), en el orden de las pestañas. */
export const CATEGORIAS_PATRIMONIO = ["monumento", "personalidad", "galeria"] as const;
export type CategoriaPatrimonio = (typeof CATEGORIAS_PATRIMONIO)[number];

/**
 * Una ficha. La foto es siempre una subida: una ilustrativa del kit pasaría
 * por un monumento de verdad. En la galería, la foto es la ficha.
 */
export const EntradaPatrimonio = z
  .object({
    id: Id.nullish(),
    cementerioId: z.int("Elegí el cementerio").positive("Elegí el cementerio"),
    categoria: z.enum(CATEGORIAS_PATRIMONIO, "Elegí una de las categorías"),
    nombre: lineaObligatoria(LARGOS.nombrePatrimonio, "Escribí el nombre"),
    detalle: linea(LARGOS.detallePatrimonio),
    texto: parrafos(LARGOS.textoPatrimonio),
    ubicacion: linea(LARGOS.ubicacionPatrimonio),
    fotoId: FotoId,
    activo: z.boolean(),
    orden: Orden,
  })
  .superRefine((d, ctx) => {
    if (d.categoria === "galeria" && d.activo && d.fotoId === null) {
      ctx.addIssue({ code: "custom", path: ["foto"], message: "Una imagen de la galería necesita su foto: subila en la pestaña Fotos y elegila acá" });
    }
  });
export type EntradaPatrimonio = z.input<typeof EntradaPatrimonio>;

// Fotos subidas (30/10/2026; docs/api-dominio.md, sección 25.7)

/** El texto alternativo: obligatorio, de 5 a 200 caracteres, en una línea. */
const AltFoto = linea(LARGOS.altFoto)
  .refine((v): v is string => v !== null, "Escribí qué se ve en la foto (para quien no la puede ver)")
  .refine((v) => v === null || v.length >= MINIMO_ALT_FOTO, `Al menos ${MINIMO_ALT_FOTO} caracteres`)
  .transform((v) => v as string);

/** Lo que acompaña a una foto nueva (el archivo va aparte). */
export const EntradaFotoSitio = z.object({
  alt: AltFoto,
  credito: linea(LARGOS.creditoFoto),
});
export type EntradaFotoSitio = z.input<typeof EntradaFotoSitio>;

/** Corregir el texto alternativo o el crédito de una foto ya subida. */
export const EntradaEditarFoto = z.object({
  id: z.string().refine((v) => RE_UUID.test(v), "Foto inválida"),
  alt: AltFoto,
  credito: linea(LARGOS.creditoFoto),
});
export type EntradaEditarFoto = z.input<typeof EntradaEditarFoto>;

/** Lee una entrada con su esquema; si no pasa, el error de validación con cada campo. */
export function leerEntradaSitio<T extends z.ZodType>(esquema: T, valor: unknown): z.output<T> {
  const r = esquema.safeParse(valor);
  if (r.success) return r.data;
  throw errorValidacion(
    r.error.issues.map((i) => ({
      ruta: i.path.map((p) => (typeof p === "number" ? `[${p}]` : String(p))).join(".").replace(/\.\[/g, "["),
      mensaje: i.message,
    })),
  );
}

// ---------------------------------------------------------------------------
// Qué se muestra
// ---------------------------------------------------------------------------

/** Una novedad está vigente si está activa y hoy (día de Tucumán) cae entre `desde` y `hasta`, inclusive. */
export function novedadVigente(n: { activa: boolean; desde: FechaISO; hasta: FechaISO }, hoy: FechaISO): boolean {
  return n.activa && n.desde <= hoy && hoy <= n.hasta;
}

/** Las fechas que vienen (después de `ahora`), de la más cercana a la más lejana, hasta `maximo`. */
export function fechasProximas<F extends { fecha: Date }>(fechas: readonly F[], ahora: Date, maximo = MAXIMO_FECHAS_PROXIMAS): F[] {
  return fechas
    .filter((f) => f.fecha.getTime() > ahora.getTime())
    .sort((a, b) => a.fecha.getTime() - b.fecha.getTime())
    .slice(0, maximo);
}
