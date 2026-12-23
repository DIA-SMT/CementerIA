#!/usr/bin/env node
// Prueba de punta a punta de la preparación de Supabase, contra simuladores
// locales (scripts/supabase/simular-local.mjs). No toca el proyecto real, ni
// .env.supabase.local, ni la base de desarrollo.
//
//   npm run supabase:probar
//
// 1. Simulador A (TLS con CA de prueba, unaccent y pg_trgm ya habilitadas en el
//    esquema extensions como si alguien las hubiera prendido desde el panel):
//    preparar.mjs DOS veces seguidas; las dos tienen que terminar con la
//    verificación en verde (idempotencia).
// 2. TLS: la CLI de Prisma (motor de migraciones) y `pg` se niegan a conectarse
//    con otra CA o con un host que no está en el certificado.
// 3. supabase/sql/ al día con las fuentes (se regenera en memoria y se compara).
// 4. Simulador B: los archivos de supabase/sql/ EN ORDEN, cada uno en una sola
//    ejecución como el SQL Editor (rol postgres), con las claves y el admin
//    generados como los de .local/; después `prisma migrate deploy` no tiene
//    que aplicar nada, y la verificación completa en verde. Los idempotentes se
//    corren dos veces; una migración repetida se niega sin cambiar nada.
// 4b. Simulador C: una base con la semilla ANTERIOR (el 30 sin lo de los
//    archivos incrementales, como 31_inhumacion.sql) y con lo que pudo haber
//    creado el admin desde entonces (un tipo de trámite y un borrador que
//    ocupan los ids que la semilla nueva usaría). Ahí, el 30 nuevo entero NO
//    sirve (se ve y se deshace) y el incremental agrega solo lo nuevo, por
//    código, igual que en B, sin tocar lo del admin; corrido dos veces, igual.
// 4c. Simulador D (28/10/2026): una base EN USO con el paquete anterior
//    (hasta *_login_propio, la semilla de entonces, 31, 40 y 45) y expedientes
//    cargados; ahí se aplica solo lo nuevo, como lo haría el usuario en el SQL
//    Editor y en el orden de supabase/sql/README.md: *_consulta_publica (el
//    relleno de los códigos de consulta, todos válidos, distintos y sin tocar
//    actualizado_en, y el trigger que no deja cambiarlos), *_sitio_publico, 32
//    (antes de la migración se niega; después, dos veces, y deja las preguntas
//    una vez), 40 y la verificación (99) sin nada en falso. Repetidas, las
//    migraciones se niegan. Y después (30/10/2026), sobre esa base que YA TIENE
//    TODO lo anterior (con contenido del sitio y fotos del kit elegidas, y el
//    45 viejo, sin el bucket sitio-publico): solo lo nuevo, *_sitio_fotos, 45
//    (el bucket nuevo; dos veces), 40 y 99, con las fotos (control 26) y el
//    bucket (27) en verde y el contenido del sitio intacto. Y (02/11/2026), sobre
//    esa misma base con TODO lo anterior: solo *_migue, 40 y 99, con Migue (28)
//    en verde, los expedientes sin tocar y las reglas del registro y los topes
//    (solo inserción, contador que solo sube) probadas con el rol de la app.
// 5. A y B son equivalentes: roles, dueños, ACL, triggers, políticas, RLS,
//    privilegios por defecto, extensiones, _prisma_migrations (definición y
//    checksums, que tienen que ser los que calcula Prisma), filas de la semilla
//    y secuencias.
// Login propio: en A y en B el admin inicial queda activo, con
// debe_cambiar_clave y con el hash de su contraseña temporal (la del archivo
// local en A, la de .local/35_admin_inicial.sql en B), nunca con la contraseña.

import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import pg from "pg";
import { archivoAdmin, archivoSemilla, generar, INCREMENTALES, SALIDA } from "./generar-sql.mjs";
import {
  CLI_PRISMA,
  RAIZ,
  ROLES,
  armarUrl,
  claveAleatoria,
  claveTemporal,
  clientePg,
  entornoHijo,
  escribirBloqueEnv,
  hashClave,
  leerArchivoClave,
  listarMigraciones,
  redactar,
  sqlClave,
  verificarHashClave,
} from "./lib.mjs";
import { configuracion, preparar, verificar } from "./preparar.mjs";
import { ADMIN_CUIL_SIMULADOR, escribirEnvSimulador, generarCertificados, levantarSimulador } from "./simular-local.mjs";

const fallas = [];
const secretos = [];
function ok(cond, texto, detalle = "") {
  console.log(`  ${cond ? "✓" : "✗"} ${texto}${detalle ? ` — ${detalle}` : ""}`);
  if (!cond) fallas.push(texto);
}
function titulo(t) {
  console.log(`\n=== ${t} ===`);
}

async function conSuper(sim, fn) {
  const c = new pg.Client({
    connectionString: sim.urlSuperusuario,
    ssl: sim.ca ? { ca: readFileSync(sim.ca, "utf8"), rejectUnauthorized: true } : undefined,
  });
  await c.connect();
  try {
    return await fn(c);
  } finally {
    await c.end();
  }
}

// ---------------------------------------------------------------------------
// 1. preparar.mjs dos veces
// ---------------------------------------------------------------------------

async function probarPreparar(sim) {
  const env = path.join(sim.dir, "a.env");
  escribirEnvSimulador(env, sim);
  for (const vuelta of [1, 2]) {
    console.log(`\n--- preparar.mjs, corrida ${vuelta} ---`);
    const { controles } = await preparar({ archivoEnv: env, silencioso: true });
    const mal = controles.filter((c) => c.ok === false);
    for (const c of controles) if (c.ok === false) console.log(`    ✗ ${c.control}: ${c.detalle}`);
    ok(mal.length === 0, `corrida ${vuelta}: verificación final`, `${controles.filter((c) => c.ok).length} controles en verde, ${mal.length} mal`);
  }
  const cfg = configuracion({ archivoEnv: env });
  ok(!cfg.nuevas.app && !cfg.nuevas.deploy, "las claves de la primera corrida quedaron en el .env y la segunda las reusó");
  const clave = leerArchivoClave(cfg.archivoClaveAdmin);
  if (clave) secretos.push(clave);
  ok(clave !== null, "la semilla dejó la contraseña temporal del admin inicial en el archivo local (al lado del .env del simulador)");
  await comprobarAdmin(sim, clave, "A (preparar.mjs)");
  return { env, cfg };
}

/** El admin inicial: activo, con debe_cambiar_clave y el hash de `clave` (la temporal), no la contraseña. */
async function comprobarAdmin(sim, clave, donde) {
  const fila = await conSuper(sim, async (c) =>
    (await c.query("SELECT activo, debe_cambiar_clave, clave_hash FROM public.usuarios WHERE cuil = $1", [ADMIN_CUIL_SIMULADOR])).rows[0],
  );
  ok(Boolean(fila?.activo && fila.debe_cambiar_clave), `${donde}: el admin inicial está activo y con debe_cambiar_clave`);
  ok(
    Boolean(clave && fila?.clave_hash?.startsWith("scrypt$") && !fila.clave_hash.includes(clave) && verificarHashClave(clave, fila.clave_hash)),
    `${donde}: el admin inicial tiene el hash scrypt de su contraseña temporal (y no la contraseña)`,
  );
}

// ---------------------------------------------------------------------------
// 2. TLS
// ---------------------------------------------------------------------------

function prismaStatus(url, caArchivo) {
  const r = spawnSync(process.execPath, [CLI_PRISMA, "migrate", "status"], {
    cwd: RAIZ,
    env: entornoHijo({ MIGRATE_DATABASE_URL: url, DATABASE_CA_FILE: caArchivo }),
    encoding: "utf8",
    windowsHide: true,
  });
  return { codigo: r.status, salida: redactar(`${r.stdout}${r.stderr}`, secretos) };
}

async function probarTls(sim, cfg) {
  const otra = generarCertificados(path.join(sim.dir, "otra-ca"), { nombre: "Otra CA (no es la del servidor)" });
  const porIp = cfg.urls.deploy.replace("@localhost:", "@127.0.0.1:");

  const bien = prismaStatus(cfg.urls.deploy, sim.ca);
  ok(bien.codigo === 0 && /up to date/i.test(bien.salida), "Prisma CLI con la CA correcta: se conecta");
  const otraCa = prismaStatus(cfg.urls.deploy, otra.ca);
  ok(otraCa.codigo !== 0, "Prisma CLI con otra CA: NO se conecta", primeraLineaError(otraCa.salida));
  const ip = prismaStatus(porIp, sim.ca);
  ok(ip.codigo !== 0, "Prisma CLI con un host que no está en el certificado: NO se conecta", primeraLineaError(ip.salida));

  for (const [nombre, url, caPem] of [
    ["otra CA", cfg.urls.app, readFileSync(otra.ca, "utf8")],
    ["host que no está en el certificado", cfg.urls.app.replace("@localhost:", "@127.0.0.1:"), readFileSync(sim.ca, "utf8")],
  ]) {
    const c = clientePg(url, { ca: { pem: caPem } });
    let error = null;
    try {
      await c.connect();
    } catch (e) {
      error = e;
    } finally {
      await c.end().catch(() => undefined);
    }
    ok(error !== null, `pg (la app) con ${nombre}: NO se conecta`, error?.code ?? error?.message ?? "");
  }
}

function primeraLineaError(salida) {
  return (salida.split("\n").find((l) => /error|P1\d{3}|certificate|tls/i.test(l)) ?? "").trim().slice(0, 140);
}

// ---------------------------------------------------------------------------
// 3 y 4. supabase/sql/
// ---------------------------------------------------------------------------

async function probarArchivos(sim) {
  const { versionados, volcado } = await generar();
  const enDisco = readdirSync(SALIDA).filter((n) => n.endsWith(".sql")).sort();
  const distintos = [...versionados].filter(([n, t]) => !enDisco.includes(n) || readFileSync(path.join(SALIDA, n), "utf8") !== t).map(([n]) => n);
  ok(
    distintos.length === 0 && enDisco.length === versionados.size,
    "supabase/sql/ está al día con las fuentes",
    distintos.length ? `distintos: ${distintos.join(", ")} (npm run supabase:sql)` : `${enDisco.length} archivos`,
  );

  // Las claves y el admin, como .local/05_claves.sql y .local/35_admin_inicial.sql.
  const claves = { app: claveAleatoria(), deploy: claveAleatoria() };
  const temporal = claveTemporal();
  secretos.push(claves.app, claves.deploy, temporal);
  const locales = {
    "05_claves.sql": `${sqlClave(ROLES.app, claves.app)}\n${sqlClave(ROLES.deploy, claves.deploy)}\n`,
    "35_admin_inicial.sql": archivoAdmin(volcado.admin, ADMIN_CUIL_SIMULADOR, volcado.motivo, hashClave(temporal)),
  };
  ok(!locales["35_admin_inicial.sql"].includes(temporal), ".local/35_admin_inicial.sql lleva el hash y no la contraseña temporal");
  const orden = [...enDisco.map((n) => ({ n, sql: readFileSync(path.join(SALIDA, n), "utf8") })), ...Object.entries(locales).map(([n, sql]) => ({ n: `.local/${n}`, sql }))].sort(
    (a, b) => path.basename(a.n).localeCompare(path.basename(b.n)),
  );

  // Como el SQL Editor: el rol postgres, cada archivo en UNA ejecución.
  const admin = clientePg(sim.urlAdmin, { ca: { pem: readFileSync(sim.ca, "utf8") } });
  await admin.connect();
  let resultado99 = null;
  try {
    for (const a of orden) {
      try {
        const r = await admin.query(a.sql);
        if (a.n === "99_verificar.sql") resultado99 = Array.isArray(r) ? r.at(-1) : r;
        console.log(`  · ${a.n}: aplicado`);
      } catch (e) {
        ok(false, `${a.n} se aplica`, redactar(e.message, secretos));
        throw e;
      }
    }
    ok(true, `los ${orden.length} archivos en orden, como el SQL Editor`);
    const filas99 = resultado99?.rows ?? [];
    const mal99 = filas99.filter((f) => f.ok === false);
    ok(filas99.length > 0 && mal99.length === 0, "99_verificar.sql con el rol postgres: nada en falso", `${filas99.filter((f) => f.ok).length} en verde, ${filas99.filter((f) => f.ok === null).length} informativos o sin permiso${mal99.length ? `; mal: ${mal99.map((f) => f.control).join(", ")}` : ""}`);

    // Idempotentes: otra vez, sin error.
    for (const n of ["00_roles.sql", "01_extensiones.sql", "02_prisma_migrations.sql", "30_semilla_produccion.sql", ...INCREMENTALES.map((i) => i.archivo), "40_cierre_api.sql", "45_storage.sql", "99_verificar.sql"]) {
      try {
        await admin.query(readFileSync(path.join(SALIDA, n), "utf8"));
        ok(true, `${n} corrido dos veces: sin error`);
      } catch (e) {
        ok(false, `${n} corrido dos veces: sin error`, e.message);
      }
    }
    await admin.query(locales["35_admin_inicial.sql"]);
    // Con OTRA temporal (otra generación): el admin ya tiene contraseña y no se pisa.
    await admin.query(archivoAdmin(volcado.admin, ADMIN_CUIL_SIMULADOR, volcado.motivo, hashClave(claveTemporal())));
    ok(true, ".local/35_admin_inicial.sql corrido dos veces (y con otra temporal): sin error");
    // Una migración repetida se niega, y no queda nada (ni postgres como miembro del owner).
    const primera = enDisco.find((n) => n.startsWith("20_migracion_"));
    try {
      await admin.query(readFileSync(path.join(SALIDA, primera), "utf8"));
      ok(false, `${primera} repetida se niega`);
    } catch (e) {
      ok(/ya está aplicada/.test(e.message), `${primera} repetida se niega`, e.message.slice(0, 100));
    }
    const miembro = (await admin.query("SELECT pg_has_role('postgres', 'cementeria_owner', 'USAGE') AS m")).rows[0].m;
    ok(!miembro, "postgres no quedó como miembro de cementeria_owner");
  } finally {
    await admin.end();
  }

  // prisma migrate deploy después de los archivos: no aplica nada.
  const env = path.join(sim.dir, "b.env");
  escribirEnvSimulador(env, sim);
  escribirBloqueEnv(env, {
    DATABASE_URL: armarUrl({ rol: ROLES.app, ref: null, host: "localhost", puerto: sim.puerto, clave: claves.app }),
    MIGRATE_DATABASE_URL: armarUrl({ rol: ROLES.deploy, ref: null, host: "localhost", puerto: sim.puerto, clave: claves.deploy }),
  });
  const cfg = configuracion({ archivoEnv: env });
  const r = spawnSync(process.execPath, [CLI_PRISMA, "migrate", "deploy"], {
    cwd: RAIZ,
    env: entornoHijo({ MIGRATE_DATABASE_URL: cfg.urls.deploy, DATABASE_CA_FILE: sim.ca }),
    encoding: "utf8",
    windowsHide: true,
  });
  const salida = redactar(`${r.stdout}${r.stderr}`, secretos);
  ok(r.status === 0 && /No pending migrations to apply/.test(salida), "prisma migrate deploy después de los archivos: no aplica nada", primeraLineaError(salida));

  const controles = await verificar(cfg, { mostrar: false });
  const mal = controles.filter((c) => c.ok === false);
  for (const c of mal) console.log(`    ✗ ${c.control}: ${c.detalle}`);
  ok(mal.length === 0, "verificación completa (como cementeria_app) sobre lo aplicado a mano", `${controles.filter((c) => c.ok).length} en verde`);
  await comprobarAdmin(sim, temporal, "B (los archivos)");
  return { volcado, versionados };
}

// ---------------------------------------------------------------------------
// 4b. Actualización de una base con la semilla anterior
// ---------------------------------------------------------------------------

/** Lo que agregan los incrementales, comparable entre bases (sin ids ni fechas). */
const CONSULTA_NUEVO = `
  SELECT jsonb_build_object('tipo', t.codigo, 'tipo_nombre', t.nombre, 'codigo', p.codigo, 'version', p.version, 'nombre', p.nombre,
                            'estado', p.estado, 'definicion', p.definicion, 'notas', p.notas_cambio, 'creado_por', p.creado_por,
                            'publicado_por', p.publicado_por, 'publicada', p.publicado_en IS NOT NULL)::text AS f
    FROM public.plantillas p JOIN public.tipos_tramite t ON t.id = p.tipo_tramite_id
   WHERE p.codigo = ANY($1) ORDER BY p.codigo, p.version`;

async function probarActualizacion(sim, simB, volcado, versionados) {
  const nuevosTipos = new Set(INCREMENTALES.flatMap((i) => i.tiposTramite));
  const nuevasPlantillas = INCREMENTALES.flatMap((i) => i.plantillas);
  const tablaVolcado = (nombre) => volcado.tablas.find((t) => t.tabla === nombre);
  // La semilla anterior: el mismo volcado sin lo de los incrementales.
  const anterior = {
    ...volcado,
    tablas: volcado.tablas.map((t) =>
      t.tabla === "tipos_tramite"
        ? { ...t, filas: t.filas.filter((f) => !nuevosTipos.has(f.codigo)) }
        : t.tabla === "plantillas"
          ? { ...t, filas: t.filas.filter((f) => !nuevasPlantillas.includes(f.codigo)) }
          : t.tabla === "sitio_preguntas" && INCREMENTALES.some((i) => i.preguntas)
            ? { ...t, filas: [] }
            : t,
    ),
  };
  const tiposAntes = anterior.tablas.find((t) => t.tabla === "tipos_tramite").filas.length;
  const plantillasAntes = anterior.tablas.find((t) => t.tabla === "plantillas").filas.length;

  const admin = clientePg(sim.urlAdmin, { ca: { pem: readFileSync(sim.ca, "utf8") } });
  await admin.connect();
  try {
    for (const n of [...versionados.keys()].filter((x) => /^(00|01|02|20)_/.test(x)).sort()) await admin.query(versionados.get(n));
    await admin.query(archivoSemilla(anterior, "semilla anterior (prueba)"));
    ok(true, `C: la base con la semilla anterior (${tiposAntes} tipos de trámite, ${plantillasAntes} plantillas)`);

    // Lo que pudo haber hecho el admin: un tipo de trámite y un borrador, que
    // toman los próximos ids (los que la semilla nueva les da a lo nuevo).
    await conSuper(sim, async (c) => {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.usuario_id', '1', true), set_config('app.motivo', 'Prueba: lo que haría el admin', true)");
      const tipo = (await c.query("INSERT INTO public.tipos_tramite (codigo, nombre) VALUES ('PRUEBA_ADMIN', 'Trámite del admin (prueba)') RETURNING id")).rows[0].id;
      await c.query(
        "INSERT INTO public.plantillas (codigo, version, tipo_tramite_id, nombre, definicion, creado_por) VALUES ('PRUEBA_ADMIN', 1, $1, 'Borrador del admin (prueba)', '{}'::jsonb, 1)",
        [tipo],
      );
      await c.query("COMMIT");
    });
    const ids = await conSuper(sim, async (c) => ({
      tipo: (await c.query("SELECT id FROM public.tipos_tramite WHERE codigo = 'PRUEBA_ADMIN'")).rows[0].id,
      plantilla: (await c.query("SELECT id FROM public.plantillas WHERE codigo = 'PRUEBA_ADMIN'")).rows[0].id,
    }));
    ok(
      tablaVolcado("tipos_tramite").filas.some((f) => nuevosTipos.has(f.codigo) && f.id === ids.tipo) &&
        tablaVolcado("plantillas").filas.some((f) => nuevasPlantillas.includes(f.codigo) && f.id === ids.plantilla),
      "C: lo del admin ocupa los ids que la semilla nueva les da a lo nuevo",
      `tipo ${ids.tipo}, plantilla ${ids.plantilla}`,
    );

    // El 30 nuevo, entero, sobre esa base: se mira lo que deja y se deshace.
    await admin.query("BEGIN");
    try {
      await admin.query(versionados.get("30_semilla_produccion.sql"));
      const f = (
        await admin.query(
          `SELECT (SELECT count(*) FROM public.tipos_tramite WHERE codigo = ANY($1))::int AS tipos,
                  (SELECT count(*) FROM public.plantillas p JOIN public.tipos_tramite t ON t.id = p.tipo_tramite_id
                    WHERE p.codigo = ANY($2) AND p.estado = 'publicada' AND t.codigo = ANY($1))::int AS bien,
                  (SELECT estado FROM public.plantillas WHERE codigo = 'PRUEBA_ADMIN') AS borrador_admin`,
          [[...nuevosTipos], nuevasPlantillas],
        )
      ).rows[0];
      ok(
        f.tipos < nuevosTipos.size || f.bien < nuevasPlantillas.length || f.borrador_admin !== "borrador",
        "C: el 30 nuevo entero sobre una base con datos del admin NO sirve (por eso el incremental)",
        `tipos nuevos ${f.tipos}/${nuevosTipos.size}, plantillas nuevas bien publicadas ${f.bien}/${nuevasPlantillas.length}, borrador del admin: ${f.borrador_admin}`,
      );
    } catch (e) {
      ok(true, "C: el 30 nuevo entero sobre una base con datos del admin NO sirve (falla)", e.message.slice(0, 120));
    } finally {
      await admin.query("ROLLBACK");
    }

    for (const inc of INCREMENTALES) {
      for (const vuelta of [1, 2]) {
        try {
          await admin.query(versionados.get(inc.archivo));
          ok(true, `C: ${inc.archivo} (vuelta ${vuelta}) se aplica`);
        } catch (e) {
          ok(false, `C: ${inc.archivo} (vuelta ${vuelta}) se aplica`, redactar(e.message, secretos));
        }
      }
    }
    const enC = await conSuper(sim, async (c) => (await c.query(CONSULTA_NUEVO, [nuevasPlantillas])).rows.map((r) => r.f));
    const enB = await conSuper(simB, async (c) => (await c.query(CONSULTA_NUEVO, [nuevasPlantillas])).rows.map((r) => r.f));
    ok(
      enC.length === nuevasPlantillas.length && JSON.stringify(enC) === JSON.stringify(enB),
      "C: lo nuevo quedó igual que en B (tipo de trámite, plantillas publicadas, definición y notas)",
      `${enC.length} plantilla(s)`,
    );
    const delAdmin = await conSuper(sim, async (c) =>
      (await c.query("SELECT p.estado, t.codigo AS tipo FROM public.plantillas p JOIN public.tipos_tramite t ON t.id = p.tipo_tramite_id WHERE p.codigo = 'PRUEBA_ADMIN'")).rows,
    );
    ok(JSON.stringify(delAdmin) === JSON.stringify([{ estado: "borrador", tipo: "PRUEBA_ADMIN" }]), "C: lo del admin quedó como estaba (su borrador sigue borrador)");
    // Las preguntas frecuentes (32_sitio_publico.sql): las mismas que en B, una vez cada una.
    const PREGUNTAS = "SELECT jsonb_build_object('pregunta', pregunta, 'respuesta', respuesta, 'orden', orden, 'activa', activa)::text AS f FROM public.sitio_preguntas ORDER BY orden, pregunta";
    const preguntasC = await conSuper(sim, async (c) => (await c.query(PREGUNTAS)).rows.map((r) => r.f));
    const preguntasB = await conSuper(simB, async (c) => (await c.query(PREGUNTAS)).rows.map((r) => r.f));
    ok(preguntasC.length > 0 && JSON.stringify(preguntasC) === JSON.stringify(preguntasB), "C: las preguntas frecuentes quedaron igual que en B", `${preguntasC.length} pregunta(s)`);
    const auditoria = await conSuper(sim, async (c) =>
      (
        await c.query(
          "SELECT tabla, operacion, count(*)::int AS n FROM auditoria.cambios WHERE motivo = $1 AND tabla IN ('tipos_tramite', 'plantillas') GROUP BY 1, 2 ORDER BY 1, 2",
          [volcado.motivo],
        )
      ).rows,
    );
    const esperada = [
      { tabla: "plantillas", operacion: "I", n: plantillasAntes + nuevasPlantillas.length },
      { tabla: "plantillas", operacion: "U", n: plantillasAntes + nuevasPlantillas.length },
      { tabla: "tipos_tramite", operacion: "I", n: tiposAntes + nuevosTipos.size },
    ];
    ok(
      JSON.stringify(auditoria) === JSON.stringify(esperada),
      "C: la auditoría tiene un alta por fila nueva y una publicación por plantilla, firmadas como la semilla",
      JSON.stringify(auditoria),
    );
  } finally {
    await admin.end();
  }
}

// ---------------------------------------------------------------------------
// 4c. Solo lo nuevo sobre una base en uso (con expedientes)
// ---------------------------------------------------------------------------

const EXPEDIENTES_EN_USO = 300;
/** Las migraciones que la base en uso todavía no tiene (28/10/2026), en orden. */
const MIGRACIONES_NUEVAS = ["consulta_publica", "sitio_publico"];
/** Lo del 30/10/2026: se aplica sobre la base que ya tiene todo lo anterior. */
const MIGRACION_FOTOS = "sitio_fotos";
/** Lo del 02/11/2026 (Migue): sobre la base que ya tiene todo lo anterior, fotos incluidas. */
const MIGRACION_MIGUE = "migue";
const CONTROL_MIGUE = "Migue: registro y topes con RLS, protegidos y con privilegios mínimos";
/** Lo del 23/12/2026 (patrimonio de los cementerios): necesita las fotos, va después de todo. */
const MIGRACION_PATRIMONIO = "sitio_patrimonio";
const CONTROL_PATRIMONIO = "sitio público: patrimonio con RLS, auditoría y sin DELETE";

/**
 * La base EN USO: el paquete que ya se aplicó en Supabase (roles, extensiones,
 * las migraciones hasta *_login_propio, la semilla de entonces sin preguntas
 * frecuentes, 31, 40 y 45) y expedientes cargados. Ahí, como en el SQL Editor y
 * en el orden de supabase/sql/README.md: la migración *_consulta_publica (el
 * relleno de los códigos y el trigger), después *_sitio_publico, 32 (dos
 * veces), 40 y 99. Cada migración, repetida, se niega.
 */
async function probarMigracionNueva(sim, versionados, volcado) {
  const migraciones = [...versionados.keys()].filter((n) => n.startsWith("20_migracion_")).sort();
  const nuevas = MIGRACIONES_NUEVAS.map((sufijo) => migraciones.find((n) => n.endsWith(`_${sufijo}.sql`)));
  if (nuevas.some((n) => !n)) throw new Error(`Falta alguna migración nueva: ${MIGRACIONES_NUEVAS.join(", ")}`);
  const [consulta, sitioPublico] = nuevas;
  const fotos = migraciones.find((n) => n.endsWith(`_${MIGRACION_FOTOS}.sql`));
  if (!fotos) throw new Error(`Falta la migración ${MIGRACION_FOTOS}`);
  const migue = migraciones.find((n) => n.endsWith(`_${MIGRACION_MIGUE}.sql`));
  if (!migue) throw new Error(`Falta la migración ${MIGRACION_MIGUE}`);
  const patrimonio = migraciones.find((n) => n.endsWith(`_${MIGRACION_PATRIMONIO}.sql`));
  if (!patrimonio) throw new Error(`Falta la migración ${MIGRACION_PATRIMONIO}`);
  // La semilla de entonces: sin la tabla de preguntas (no existía).
  const semillaAnterior = archivoSemilla({ ...volcado, tablas: volcado.tablas.filter((t) => t.tabla !== "sitio_preguntas") }, "semilla anterior (prueba)");
  const anteriores = [
    ...["00_roles.sql", "01_extensiones.sql", "02_prisma_migrations.sql"].map((n) => ({ n, sql: versionados.get(n) })),
    ...migraciones.filter((n) => !nuevas.includes(n) && n !== fotos && n !== migue && n !== patrimonio).map((n) => ({ n, sql: versionados.get(n) })),
    { n: "30_semilla_produccion.sql (anterior)", sql: semillaAnterior },
    ...["31_inhumacion.sql", "40_cierre_api.sql", "45_storage.sql"].map((n) => ({ n, sql: versionados.get(n) })),
  ];
  const admin = clientePg(sim.urlAdmin, { ca: { pem: readFileSync(sim.ca, "utf8") } });
  await admin.connect();
  try {
    for (const a of anteriores) await admin.query(a.sql);
    // El 45 de entonces creaba solo el bucket de adjuntos.
    await conSuper(sim, (c) => c.query("DELETE FROM storage.buckets WHERE id = 'sitio-publico'"));
    ok(true, `D: la base con el paquete anterior (${anteriores.length} archivos, sin ${[...nuevas, fotos, migue, patrimonio].join(" ni ")} y sin el bucket sitio-publico)`);

    // Expedientes como los dejaría la app (firmados por SISTEMA), en una base que todavía no tiene la columna.
    await conSuper(sim, async (c) => {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.usuario_id', '1', true)");
      await c.query(
        `INSERT INTO public.expedientes (anio, secuencia, numero_interno, fecha_inicio, tipo_tramite_id, plantilla_id, cementerio_id,
                                         tipo_monumento, forma_pago, paso_clave, paso_orden, area_actual_id, area_responsable_id,
                                         en_area_desde, creado_por)
         SELECT 2026, g, format('CEM-2026-%s', lpad(g::text, 5, '0')), (now() AT TIME ZONE 'America/Argentina/Tucuman')::date,
                p.tipo_tramite_id, p.id, c.id, c.tipos_monumento[1], 'contado', p.definicion -> 'pasos' -> 0 ->> 'clave', 1, a.id, a.id,
                now() - interval '3 days', 1
           FROM generate_series(1, $1::int) g,
                (SELECT * FROM public.plantillas WHERE codigo = 'RENOV_CONTADO' AND estado = 'publicada') p,
                (SELECT * FROM public.cementerios ORDER BY id LIMIT 1) c,
                (SELECT id FROM public.areas WHERE codigo = 'MESA_ENTRADAS') a`,
        [EXPEDIENTES_EN_USO],
      );
      await c.query("COMMIT");
    });
    const antes = await conSuper(sim, async (c) => (await c.query("SELECT count(*)::int AS n, max(actualizado_en) AS ultimo FROM public.expedientes")).rows[0]);
    ok(antes.n === EXPEDIENTES_EN_USO, `D: ${antes.n} expedientes cargados antes de las migraciones nuevas`);

    // 1. La consulta pública.
    await admin.query(versionados.get(consulta));
    ok(true, `D: ${consulta} se aplica sobre la base en uso`);
    const despues = await conSuper(sim, async (c) =>
      (
        await c.query(`SELECT count(*)::int AS n, count(codigo_consulta)::int AS con_codigo,
                              count(*) FILTER (WHERE codigo_consulta ~ '^[0-9A-HJKMNP-TV-Z]{8}$')::int AS validos,
                              count(DISTINCT codigo_consulta)::int AS distintos, max(actualizado_en) AS ultimo
                         FROM public.expedientes`)
      ).rows[0],
    );
    ok(
      despues.n === EXPEDIENTES_EN_USO && despues.con_codigo === despues.n && despues.validos === despues.n && despues.distintos === despues.n,
      "D: el relleno le dio a cada expediente un código válido y distinto",
      `${despues.con_codigo} con código, ${despues.validos} válidos, ${despues.distintos} distintos`,
    );
    ok(String(despues.ultimo) === String(antes.ultimo), "D: el relleno no tocó actualizado_en (no es un cambio del expediente)");

    const cambio = await conSuper(sim, async (c) => {
      try {
        await c.query("BEGIN");
        await c.query("SELECT set_config('app.usuario_id', '1', true)");
        await c.query("UPDATE public.expedientes SET codigo_consulta = 'AAAABBBB' WHERE secuencia = 1");
        return null;
      } catch (e) {
        return e.message;
      } finally {
        await c.query("ROLLBACK");
      }
    });
    ok(/solo cambia con/.test(cambio ?? ""), "D: un UPDATE del código (aun como superusuario) se niega", cambio ?? "se aplicó");

    // 2. El sitio público: antes de su migración, el 32 se niega (no está la tabla).
    try {
      await admin.query(versionados.get("32_sitio_publico.sql"));
      ok(false, "D: 32_sitio_publico.sql antes de la migración del sitio se niega");
    } catch (e) {
      ok(/Falta la tabla sitio_preguntas/.test(e.message), "D: 32_sitio_publico.sql antes de la migración del sitio se niega", e.message.slice(0, 100));
    }
    await admin.query(versionados.get(sitioPublico));
    ok(true, `D: ${sitioPublico} se aplica sobre la base en uso`);
    for (const vuelta of [1, 2]) {
      await admin.query(versionados.get("32_sitio_publico.sql"));
      ok(true, `D: 32_sitio_publico.sql (vuelta ${vuelta}) se aplica`);
    }
    const preguntas = await conSuper(sim, async (c) => (await c.query("SELECT pregunta FROM public.sitio_preguntas ORDER BY orden, id")).rows.map((f) => f.pregunta));
    const esperadas = volcado.tablas.find((t) => t.tabla === "sitio_preguntas").filas.map((f) => f.pregunta);
    ok(JSON.stringify(preguntas) === JSON.stringify(esperadas), "D: las preguntas frecuentes iniciales, una vez cada una", `${preguntas.length} pregunta(s)`);
    const otras = await conSuper(sim, async (c) =>
      (
        await c.query(`SELECT (SELECT count(*) FROM public.sitio_cementerios) + (SELECT count(*) FROM public.sitio_recorridos)
                              + (SELECT count(*) FROM public.sitio_novedades) + (SELECT count(*) FROM public.sitio_contacto) AS n`)
      ).rows[0].n,
    );
    ok(Number(otras) === 0, "D: lo demás del sitio arranca vacío (lo carga la Dirección)");

    for (const n of ["40_cierre_api.sql", "99_verificar.sql"]) {
      const r = await admin.query(versionados.get(n));
      if (n === "99_verificar.sql") {
        const filas = (Array.isArray(r) ? r.at(-1) : r).rows;
        // Las fotos (26) y su bucket (27) son del paso siguiente (30/10/2026): todavía en falso.
        const DESPUES = ["sitio público: fotos con RLS, auditoría y sin DELETE", "Storage: bucket sitio-publico privado", CONTROL_MIGUE, CONTROL_PATRIMONIO];
        const mal = filas.filter((f) => f.ok === false && !DESPUES.includes(f.control));
        const control = (nombre) => filas.find((f) => f.control === nombre)?.ok;
        ok(
          mal.length === 0 &&
            control("consulta pública: código e intentos protegidos") === true &&
            control("sitio público: RLS, auditoría y privilegios") === true,
          "D: 99_verificar.sql después: nada en falso (salvo lo del paso siguiente), y el código, los intentos y las tablas del sitio protegidos",
          mal.map((f) => f.control).join(", "),
        );
      }
    }
    for (const m of nuevas) {
      try {
        await admin.query(versionados.get(m));
        ok(false, `D: ${m} repetida se niega`);
      } catch (e) {
        ok(/ya está aplicada/.test(e.message), `D: ${m} repetida se niega`, e.message.slice(0, 100));
      }
    }

    // 3. Las fotos propias (30/10/2026), sobre la base que ya tiene TODO lo
    // anterior, con contenido del sitio cargado (fotos del kit elegidas).
    await conSuper(sim, async (c) => {
      await c.query("BEGIN");
      await c.query("SELECT set_config('app.usuario_id', '1', true)");
      await c.query(`INSERT INTO public.sitio_cementerios (cementerio_id, domicilio, foto)
                     SELECT id, 'Domicilio de prueba ' || id, 'panoramica' FROM public.cementerios ORDER BY id LIMIT 2`);
      await c.query("INSERT INTO public.sitio_recorridos (nombre, foto) VALUES ('Recorrido de prueba', 'avenida-azul'), ('Sin foto', NULL)");
      await c.query("COMMIT");
    });
    const contenidoAntes = await conSuper(sim, async (c) =>
      (await c.query("SELECT (SELECT json_agg(t ORDER BY cementerio_id) FROM public.sitio_cementerios t)::text || (SELECT json_agg(t ORDER BY id) FROM public.sitio_recorridos t)::text AS j")).rows[0].j,
    );
    const v0 = (await admin.query(versionados.get("99_verificar.sql")));
    const filas0 = (Array.isArray(v0) ? v0.at(-1) : v0).rows;
    ok(
      filas0.find((f) => f.control === "sitio público: fotos con RLS, auditoría y sin DELETE")?.ok === false &&
        filas0.find((f) => f.control === "Storage: bucket sitio-publico privado")?.ok === false,
      "D: antes de lo del 30/10, 99_verificar.sql marca en falso las fotos (26) y el bucket sitio-publico (27)",
    );

    await admin.query(versionados.get(fotos));
    ok(true, `D: ${fotos} se aplica sobre la base que ya tiene todo lo anterior`);
    const contenidoDespues = await conSuper(sim, async (c) =>
      (await c.query(`SELECT (SELECT json_agg(t ORDER BY cementerio_id) FROM (SELECT * FROM public.sitio_cementerios) t)::text
                            || (SELECT json_agg(t ORDER BY id) FROM (SELECT * FROM public.sitio_recorridos) t)::text AS j,
                            (SELECT count(*) FROM public.sitio_cementerios WHERE foto_id IS NOT NULL)
                            + (SELECT count(*) FROM public.sitio_recorridos WHERE foto_id IS NOT NULL) AS con_foto_id`)).rows[0],
    );
    ok(
      contenidoDespues.j.replaceAll(',"foto_id":null', "") === contenidoAntes && Number(contenidoDespues.con_foto_id) === 0,
      "D: el contenido del sitio quedó igual (las fotos del kit elegidas siguen; foto_id vacío)",
    );
    for (const vuelta of [1, 2]) {
      await admin.query(versionados.get("45_storage.sql"));
      ok(true, `D: 45_storage.sql (vuelta ${vuelta}) crea el bucket sitio-publico y deja el de adjuntos como estaba`);
    }
    const buckets = await conSuper(sim, async (c) =>
      (await c.query("SELECT id, public, file_size_limit::text AS limite, allowed_mime_types::text AS tipos FROM storage.buckets ORDER BY id")).rows,
    );
    ok(
      JSON.stringify(buckets) ===
        JSON.stringify([
          { id: "adjuntos", public: false, limite: "10485760", tipos: "{application/pdf,image/jpeg,image/png}" },
          { id: "sitio-publico", public: false, limite: "15728640", tipos: "{image/jpeg,image/png,image/webp}" },
        ]),
      "D: los dos buckets, privados y con sus límites",
      JSON.stringify(buckets),
    );
    for (const n of ["40_cierre_api.sql", "99_verificar.sql"]) {
      const r = await admin.query(versionados.get(n));
      if (n === "99_verificar.sql") {
        const filas = (Array.isArray(r) ? r.at(-1) : r).rows;
        // Migue (28) es del paso siguiente (02/11/2026): todavía en falso.
        const mal = filas.filter((f) => f.ok === false && f.control !== CONTROL_MIGUE && f.control !== CONTROL_PATRIMONIO);
        const control = (nombre) => filas.find((f) => f.control === nombre)?.ok;
        ok(
          mal.length === 0 &&
            control("sitio público: fotos con RLS, auditoría y sin DELETE") === true &&
            control("Storage: bucket sitio-publico privado") === true &&
            control("sitio público: RLS, auditoría y privilegios") === true &&
            control(CONTROL_MIGUE) === false,
          "D: 99_verificar.sql después de lo del 30/10: nada en falso (salvo Migue, del paso siguiente), con las fotos (26) y el bucket sitio-publico (27) en verde",
          mal.map((f) => f.control).join(", "),
        );
      }
    }
    // La app (cementeria_app) puede subir y dar de baja, nunca borrar; y la regla de una sola foto vale.
    const reglas = await conSuper(sim, async (c) => {
      const r = [];
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE cementeria_app");
        await c.query("SELECT set_config('app.usuario_id', '1', true)");
        const id = (await c.query(`INSERT INTO public.sitio_fotos (id, ruta, alt, ancho, alto, bytes, sha256, subida_por)
                                   SELECT g, 'fotos/' || g, 'Foto de prueba', 1920, 1080, 1000, repeat('a', 64), 1 FROM gen_random_uuid() g RETURNING id`)).rows[0].id;
        r.push("subió");
        await c.query("SAVEPOINT s");
        try {
          await c.query("UPDATE public.sitio_recorridos SET foto_id = $1 WHERE nombre = 'Recorrido de prueba'", [id]);
          r.push("las dos fotos: se aceptó");
        } catch {
          r.push("las dos fotos: rechazado");
          await c.query("ROLLBACK TO SAVEPOINT s");
        }
        await c.query("SAVEPOINT s2");
        try {
          await c.query("DELETE FROM public.sitio_fotos WHERE id = $1", [id]);
          r.push("borrar: se aceptó");
        } catch {
          r.push("borrar: rechazado");
          await c.query("ROLLBACK TO SAVEPOINT s2");
        }
      } finally {
        await c.query("ROLLBACK");
      }
      return r;
    });
    ok(JSON.stringify(reglas) === JSON.stringify(["subió", "las dos fotos: rechazado", "borrar: rechazado"]), "D: la app sube una foto, no puede dejar dos fotos ni borrar", reglas.join("; "));
    try {
      await admin.query(versionados.get(fotos));
      ok(false, `D: ${fotos} repetida se niega`);
    } catch (e) {
      ok(/ya está aplicada/.test(e.message), `D: ${fotos} repetida se niega`, e.message.slice(0, 100));
    }

    // 4. Migue (02/11/2026), sobre la base que ya tiene TODO lo anterior (fotos incluidas).
    const expedientesAntes = await conSuper(sim, async (c) => (await c.query("SELECT count(*)::int AS n, max(actualizado_en) AS ultimo FROM public.expedientes")).rows[0]);
    await admin.query(versionados.get(migue));
    ok(true, `D: ${migue} se aplica sobre la base que ya tiene todo lo anterior`);
    const expedientesDespues = await conSuper(sim, async (c) => (await c.query("SELECT count(*)::int AS n, max(actualizado_en) AS ultimo FROM public.expedientes")).rows[0]);
    ok(
      expedientesDespues.n === expedientesAntes.n && String(expedientesDespues.ultimo) === String(expedientesAntes.ultimo),
      "D: la migración de Migue no toca los expedientes",
    );
    for (const n of ["40_cierre_api.sql", "99_verificar.sql"]) {
      const r = await admin.query(versionados.get(n));
      if (n === "99_verificar.sql") {
        const filas = (Array.isArray(r) ? r.at(-1) : r).rows;
        // El patrimonio (29) es del paso siguiente (23/12/2026): todavía en falso.
        const mal = filas.filter((f) => f.ok === false && f.control !== CONTROL_PATRIMONIO);
        ok(
          mal.length === 0 && filas.find((f) => f.control === CONTROL_MIGUE)?.ok === true,
          "D: 99_verificar.sql después de lo del 02/11: nada en falso (salvo el patrimonio, del paso siguiente), con Migue (28) en verde",
          mal.map((f) => f.control).join(", "),
        );
      }
    }
    // La app: el registro es solo inserción (lo público sin usuario), el contador solo sube y nada nuevo se borra.
    const reglasMigue = await conSuper(sim, async (c) => {
      const r = [];
      const intentar = async (nombre, sql) => {
        await c.query("SAVEPOINT m");
        try {
          await c.query(sql);
          r.push(`${nombre}: se aceptó`);
        } catch {
          r.push(`${nombre}: rechazado`);
          await c.query("ROLLBACK TO SAVEPOINT m");
        }
      };
      await c.query("BEGIN");
      try {
        await c.query("SET LOCAL ROLE cementeria_app");
        await c.query("SELECT set_config('app.usuario_id', '1', true)");
        await intentar("registrar lo público", "INSERT INTO auditoria.consultas_migue (canal, resultado, duracion_ms, pregunta, respuesta) VALUES ('publico', 'respondida', 10, 'horarios', 'De 8 a 18 h')");
        await intentar("lo público con usuario", "INSERT INTO auditoria.consultas_migue (canal, resultado, duracion_ms, pregunta, respuesta, usuario_id) VALUES ('publico', 'respondida', 10, 'x', 'y', 1)");
        await intentar("modificar el registro", "UPDATE auditoria.consultas_migue SET respuesta = 'otra'");
        await intentar("borrar una consulta nueva", "DELETE FROM auditoria.consultas_migue");
        await intentar("contar", "INSERT INTO public.consumo_migue (clave, ventana, consultas) VALUES (repeat('a', 32), date_trunc('hour', now()), 1) ON CONFLICT (clave, ventana) DO UPDATE SET consultas = consumo_migue.consultas + 1");
        await intentar("bajar el contador", "UPDATE public.consumo_migue SET consultas = 0");
        await intentar("borrar la hora en curso", "DELETE FROM public.consumo_migue");
        await intentar("la purga", "SELECT * FROM public.f_purgar_migue()");
      } finally {
        await c.query("ROLLBACK");
      }
      return r;
    });
    ok(
      JSON.stringify(reglasMigue) ===
        JSON.stringify([
          "registrar lo público: se aceptó",
          "lo público con usuario: rechazado",
          "modificar el registro: rechazado",
          "borrar una consulta nueva: rechazado",
          "contar: se aceptó",
          "bajar el contador: rechazado",
          "borrar la hora en curso: rechazado",
          "la purga: se aceptó",
        ]),
      "D: Migue: el registro es solo inserción (lo público sin usuario), el contador solo sube y nada nuevo se borra",
      reglasMigue.join("; "),
    );
    try {
      await admin.query(versionados.get(migue));
      ok(false, `D: ${migue} repetida se niega`);
    } catch (e) {
      ok(/ya está aplicada/.test(e.message), `D: ${migue} repetida se niega`, e.message.slice(0, 100));
    }

    // 5. El patrimonio de los cementerios (23/12/2026), sobre la base que ya tiene TODO lo anterior.
    await admin.query(versionados.get(patrimonio));
    ok(true, `D: ${patrimonio} se aplica sobre la base que ya tiene todo lo anterior`);
    for (const n of ["40_cierre_api.sql", "99_verificar.sql"]) {
      const r = await admin.query(versionados.get(n));
      if (n === "99_verificar.sql") {
        const filas = (Array.isArray(r) ? r.at(-1) : r).rows;
        const mal = filas.filter((f) => f.ok === false);
        ok(
          mal.length === 0 && filas.find((f) => f.control === CONTROL_PATRIMONIO)?.ok === true,
          "D: 99_verificar.sql después de lo del 23/12: nada en falso, con el patrimonio (29) en verde",
          mal.map((f) => f.control).join(", "),
        );
      }
    }
    try {
      await admin.query(versionados.get(patrimonio));
      ok(false, `D: ${patrimonio} repetida se niega`);
    } catch (e) {
      ok(/ya está aplicada/.test(e.message), `D: ${patrimonio} repetida se niega`, e.message.slice(0, 100));
    }
  } finally {
    await admin.end();
  }
}

// ---------------------------------------------------------------------------
// 5. Equivalencia
// ---------------------------------------------------------------------------

const CONSULTAS_ESTADO = {
  roles: `SELECT rolname, rolsuper, rolinherit, rolcreaterole, rolcreatedb, rolcanlogin, rolreplication, rolbypassrls,
                 (SELECT array_agg(c ORDER BY c) FROM pg_db_role_setting s, unnest(s.setconfig) c WHERE s.setrole = r.oid) AS ajustes,
                 (SELECT array_agg(g.rolname ORDER BY g.rolname) FROM pg_auth_members m JOIN pg_roles g ON g.oid = m.roleid WHERE m.member = r.oid) AS miembro_de
            FROM pg_roles r WHERE rolname LIKE 'cementeria%' OR rolname IN ('postgres', 'anon', 'authenticated', 'service_role') ORDER BY 1`,
  objetos: `SELECT n.nspname, c.relname, c.relkind, c.relowner::regrole::text AS dueno, c.relacl::text AS acl, c.relrowsecurity, c.relforcerowsecurity
              FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
             WHERE n.nspname IN ('public', 'auditoria') AND c.relkind IN ('r', 'p', 'S', 'v', 'm', 'i') ORDER BY 1, 2`,
  funciones: `SELECT n.nspname, p.proname, pg_get_function_identity_arguments(p.oid) AS args, p.proowner::regrole::text AS dueno, p.proacl::text AS acl
                FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname IN ('public', 'auditoria') ORDER BY 1, 2, 3`,
  esquemas: `SELECT nspname, nspowner::regrole::text AS dueno, nspacl::text AS acl FROM pg_namespace WHERE nspname IN ('public', 'auditoria', 'extensions') ORDER BY 1`,
  base: `SELECT datname, datdba::regrole::text AS dueno, datacl::text AS acl FROM pg_database WHERE datname = 'postgres'`,
  triggers: `SELECT c.relname, t.tgname, t.tgenabled FROM pg_trigger t JOIN pg_class c ON c.oid = t.tgrelid
              WHERE NOT t.tgisinternal AND c.relnamespace IN ('public'::regnamespace, 'auditoria'::regnamespace) ORDER BY 1, 2`,
  politicas: `SELECT schemaname, tablename, policyname, permissive, roles::text, cmd, qual, with_check FROM pg_policies ORDER BY 1, 2, 3`,
  defaults: `SELECT defaclrole::regrole::text AS rol, defaclnamespace::regnamespace::text AS esquema, defaclobjtype, defaclacl::text AS acl FROM pg_default_acl ORDER BY 1, 2, 3`,
  extensiones: `SELECT extname, extversion, extnamespace::regnamespace::text AS esquema, extowner::regrole::text AS dueno FROM pg_extension ORDER BY 1`,
  columnas_prisma: `SELECT a.attname, format_type(a.atttypid, a.atttypmod) AS tipo, a.attnotnull, pg_get_expr(d.adbin, d.adrelid) AS defecto
                      FROM pg_attribute a LEFT JOIN pg_attrdef d ON d.adrelid = a.attrelid AND d.adnum = a.attnum
                     WHERE a.attrelid = 'public._prisma_migrations'::regclass AND a.attnum > 0 ORDER BY a.attnum`,
  indices_prisma: `SELECT indexrelid::regclass::text AS indice, pg_get_indexdef(indexrelid) AS def FROM pg_index WHERE indrelid = 'public._prisma_migrations'::regclass`,
  migraciones: `SELECT migration_name, checksum, applied_steps_count, finished_at IS NOT NULL AS terminada, logs, rolled_back_at FROM public._prisma_migrations ORDER BY 1`,
  // Las secuencias de la semilla y de usuarios no se comparan por valor: la
  // semilla en TS, al correr de nuevo, gasta números aunque no inserte (ON
  // CONFLICT DO NOTHING igual pide nextval), y A corrió dos veces. Lo que
  // importa es que el próximo id no choque con uno existente.
  secuencias: `SELECT t.tabla, s.last_value >= (xpath('/row/m/text()', query_to_xml(format('SELECT coalesce(max(id), 0) AS m FROM public.%I', t.tabla), false, true, '')))[1]::text::bigint AS sin_choque
                FROM unnest(ARRAY['areas', 'tipos_monumento', 'tipos_tramite', 'cementerios', 'plantillas', 'usuarios']) AS t(tabla)
                JOIN pg_sequences s ON s.schemaname = 'public' AND s.sequencename = t.tabla || '_id_seq'
               ORDER BY 1`,
  auditoria: `SELECT tabla, operacion, motivo, count(*) AS n FROM auditoria.cambios GROUP BY 1, 2, 3 ORDER BY 1, 2, 3`,
  // El bucket de adjuntos (45_storage.sql) y que no haya políticas en storage.
  storage: `SELECT id, name, public, file_size_limit, allowed_mime_types,
                   (SELECT count(*) FROM pg_policies WHERE schemaname = 'storage') AS politicas
              FROM storage.buckets ORDER BY id`,
};

async function estado(sim) {
  return conSuper(sim, async (c) => {
    const e = {};
    for (const [k, sql] of Object.entries(CONSULTAS_ESTADO)) e[k] = (await c.query(sql)).rows;
    // Filas de la semilla y de usuarios, sin las fechas (son las del momento).
    for (const tabla of ["areas", "tipos_monumento", "tipos_tramite", "cementerios", "feriados", "feriados_anios", "plantillas", "sitio_preguntas", "usuarios", "expedientes", "movimientos"]) {
      e[`filas_${tabla}`] = (
        // De usuarios, el hash no se compara (cada lado tiene su temporal): solo si hay.
        await c.query(
          `SELECT (to_jsonb(t) - ARRAY['creado_en', 'actualizado_en', 'publicado_en', 'ultimo_ingreso', 'cerrado_en', 'clave_cambiada_en', 'bloqueado_hasta', 'clave_hash'])
                  || CASE WHEN to_jsonb(t) ? 'clave_hash' THEN jsonb_build_object('con_clave', to_jsonb(t) ->> 'clave_hash' IS NOT NULL) ELSE '{}'::jsonb END AS f
             FROM public.${tabla} t ORDER BY 1`,
        )
      ).rows.map((r) => JSON.stringify(r.f));
    }
    return e;
  });
}

function comparar(a, b) {
  for (const k of Object.keys(a)) {
    const iguales = JSON.stringify(a[k]) === JSON.stringify(b[k]);
    let detalle = `${a[k].length} fila(s)`;
    if (!iguales) {
      const sa = new Set(a[k].map((x) => JSON.stringify(x)));
      const sb = new Set(b[k].map((x) => JSON.stringify(x)));
      const soloA = [...sa].filter((x) => !sb.has(x)).slice(0, 3);
      const soloB = [...sb].filter((x) => !sa.has(x)).slice(0, 3);
      detalle = `solo con preparar: ${soloA.join(" | ").slice(0, 400)} ; solo con los archivos: ${soloB.join(" | ").slice(0, 400)}`;
    }
    ok(iguales, `equivalentes: ${k}`, detalle);
  }
}

// ---------------------------------------------------------------------------

async function main() {
  const simA = await levantarSimulador({ tls: true, extensionesEnExtensions: true });
  secretos.push(...simA.secretos);
  let simB;
  let simC;
  let simD;
  try {
    simB = await levantarSimulador({ tls: true });
    secretos.push(...simB.secretos);

    titulo("1. preparar.mjs dos veces (simulador A, con las extensiones en el esquema extensions)");
    const { cfg } = await probarPreparar(simA);
    secretos.push(cfg.claves.app, cfg.claves.deploy);

    titulo("2. TLS: CA y nombre del host");
    await probarTls(simA, cfg);

    titulo("3 y 4. supabase/sql/ en orden, como el SQL Editor (simulador B)");
    const { volcado, versionados } = await probarArchivos(simB);

    titulo("4b. Una base con la semilla anterior: el incremental (simulador C)");
    simC = await levantarSimulador({ tls: true });
    secretos.push(...simC.secretos);
    await probarActualizacion(simC, simB, volcado, versionados);

    titulo("4c. Una base en uso (paquete anterior y expedientes): solo lo nuevo, en el orden del README (simulador D)");
    simD = await levantarSimulador({ tls: true });
    secretos.push(...simD.secretos);
    await probarMigracionNueva(simD, versionados, volcado);

    titulo("5. Lo que dejan preparar.mjs (A) y los archivos (B)");
    const checksums = (await listarMigraciones()).map((m) => [m.nombre, m.checksum]);
    const [ea, eb] = [await estado(simA), await estado(simB)];
    ok(
      JSON.stringify(ea.migraciones.map((m) => [m.migration_name, m.checksum])) === JSON.stringify(checksums),
      "los checksums que guardó Prisma son el SHA-256 de cada migration.sql (los de los archivos)",
    );
    ok(
      [ea, eb].every((e) => e.secuencias.length === 6 && e.secuencias.every((f) => f.sin_choque === true)),
      "las secuencias de la semilla y de usuarios no chocan con los ids existentes (en A y en B)",
    );
    comparar(ea, eb);
  } finally {
    await simA.limpiar().catch(() => undefined);
    await simB?.limpiar().catch(() => undefined);
    await simC?.limpiar().catch(() => undefined);
    await simD?.limpiar().catch(() => undefined);
  }
  console.log(`\n${fallas.length ? `✗ ${fallas.length} FALLA(S): ${fallas.join("; ")}` : "✓ Todo en verde."}`);
  return fallas.length ? 1 : 0;
}

try {
  process.exit(await main());
} catch (e) {
  console.error(`✗ ${redactar(e instanceof Error ? e.stack ?? e.message : String(e), secretos)}`);
  process.exit(1);
}
