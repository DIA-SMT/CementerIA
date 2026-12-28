import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { register } from "@/instrumentation";
import { devLoginPara, EntornoInvalido, esHostDeStaging, leerEntorno, validarEntornoAlIniciar } from "./entorno";

const SECRETO = "secreto-de-prueba-que-tiene-mas-de-32-caracteres";
const BASE = "postgresql://cementeria_app:clave-ficticia@localhost:54329/cementeria";

function problemasDe(fn: () => unknown): string[] {
  try {
    fn();
  } catch (error) {
    if (error instanceof EntornoInvalido) return [...error.problemas];
    throw error;
  }
  throw new Error("se esperaba EntornoInvalido");
}

beforeEach(() => {
  vi.spyOn(console, "info").mockImplementation(() => undefined);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("leerEntorno: lo básico", () => {
  it("con lo mínimo arranca en desarrollo, sin Cidituc ni login simulado", () => {
    const e = leerEntorno({ SESSION_SECRET: SECRETO });
    expect(e).toMatchObject({
      nodeEnv: "development",
      produccion: false,
      secretoSesion: SECRETO,
      cidituc: null,
      ciditucVecinos: null,
      devLogin: { habilitado: false },
    });
  });

  it("exige SESSION_SECRET de 32 caracteres o más, sin repetir el valor en el error", () => {
    expect(problemasDe(() => leerEntorno({}))).toEqual([expect.stringMatching(/^SESSION_SECRET: falta/)]);
    const problemas = problemasDe(() => leerEntorno({ SESSION_SECRET: "secreto-corto-ficticio" }));
    expect(problemas).toEqual([expect.stringMatching(/^SESSION_SECRET: .*32/)]);
    expect(problemas.join(" ")).not.toContain("secreto-corto-ficticio");
  });

  it("junta todos los problemas, no solo el primero", () => {
    const problemas = problemasDe(() =>
      leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN: "1", CIDITUC_HABILITADO: "1" }),
    );
    expect(problemas).toHaveLength(3);
  });
});

describe("leerEntorno: login simulado", () => {
  it("en desarrollo, AUTH_DEV_LOGIN=1 lo habilita para cualquier usuario activo", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN: "1" }).devLogin).toEqual({
      habilitado: true,
      listaBlanca: null,
    });
    expect(leerEntorno({ SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN: "0" }).devLogin).toEqual({ habilitado: false });
  });

  it.each([["1"], ["0"], [""], ["   "]])(
    "la app no arranca en producción con AUTH_DEV_LOGIN definida (%j)",
    (valor) => {
      expect(
        problemasDe(() => leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN: valor })),
      ).toEqual([expect.stringMatching(/^AUTH_DEV_LOGIN: no puede estar definida en producción/)]);
    },
  );

  it("en producción sin AUTH_DEV_LOGIN no hay login simulado", () => {
    expect(leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO }).devLogin).toEqual({ habilitado: false });
  });

  it("staging: AUTH_DEV_LOGIN_STAGING con la lista blanca y un host de staging", () => {
    const e = leerEntorno({
      NODE_ENV: "production",
      SESSION_SECRET: SECRETO,
      APP_URL: "https://cementeria-staging.ejemplo.invalid",
      AUTH_DEV_LOGIN_STAGING: "20000000001, 27000000022",
    });
    expect(e.devLogin).toEqual({ habilitado: true, listaBlanca: new Set(["20000000001", "27000000022"]) });
  });

  it("staging: se niega a arrancar si el host no es de staging", () => {
    expect(
      problemasDe(() =>
        leerEntorno({
          NODE_ENV: "production",
          SESSION_SECRET: SECRETO,
          APP_URL: "https://cementeria.ejemplo.invalid",
          AUTH_DEV_LOGIN_STAGING: "20000000001",
        }),
      ),
    ).toEqual([expect.stringMatching(/no es de staging/)]);
  });

  it("staging: sin APP_URL no puede saber el host, y no arranca", () => {
    expect(
      problemasDe(() =>
        leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN_STAGING: "20000000001" }),
      ),
    ).toEqual([expect.stringMatching(/^APP_URL/)]);
  });

  it.each([["1"], ["si"], ["20000000001;27000000022"], ["2000000000"]])(
    "AUTH_DEV_LOGIN_STAGING tiene que ser una lista de CUILs: %j no sirve",
    (valor) => {
      expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN_STAGING: valor }))).toEqual([
        expect.stringMatching(/^AUTH_DEV_LOGIN_STAGING/),
      ]);
    },
  );
});

describe("leerEntorno: Cidituc del personal", () => {
  it("con CIDITUC_HABILITADO=1, la misma configuración, sin prender el de vecinos", () => {
    const e = leerEntorno({
      SESSION_SECRET: SECRETO,
      CIDITUC_HABILITADO: "1",
      CIDITUC_API_URL: "https://estadisticas.ejemplo.invalid:5000/",
      CIDITUC_CALLBACK_URL: "http://localhost:3000/auth/cidituc/callback",
      CIDITUC_CLAVE_APP: "cementeria-staging",
    });
    expect(e.cidituc).toEqual({
      loginUrl: "https://ciudaddigital.smt.gob.ar",
      apiUrl: "https://estadisticas.ejemplo.invalid:5000",
      clave: "cementeria-staging",
    });
    expect(e.ciditucVecinos).toBeNull();
  });

  it("necesita la API y la URL de regreso", () => {
    expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, CIDITUC_HABILITADO: "1" }))).toEqual([
      expect.stringMatching(/^CIDITUC_API_URL: hace falta con CIDITUC_HABILITADO=1/),
      expect.stringMatching(/^CIDITUC_CALLBACK_URL: hace falta con CIDITUC_HABILITADO=1/),
    ]);
  });

  it("CIDITUC_HABILITADO solo admite 0 o 1", () => {
    expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, CIDITUC_HABILITADO: "true" }))).toEqual([
      expect.stringMatching(/^CIDITUC_HABILITADO/),
    ]);
  });
});

describe("esHostDeStaging y devLoginPara", () => {
  it.each([
    ["cementeria-staging.smt.gob.ar", true],
    ["staging.cementerios.smt.gob.ar", true],
    // Un host local no es staging: detrás de nginx el cliente elige el Host.
    ["localhost", false],
    ["127.0.0.1", false],
    ["[::1]", false],
    ["cementeria.smt.gob.ar", false],
    ["stagingcementeria.smt.gob.ar", false],
  ])("%s → %s", (host, esperado) => {
    expect(esHostDeStaging(host)).toBe(esperado);
  });

  it.each(["http://localhost:3010", "http://127.0.0.1:3010", "https://localhost", "http://[::1]:3010"])(
    "en producción, con lista blanca y APP_URL=%s, no arranca",
    (appUrl) => {
      const problemas = problemasDe(() =>
        leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN_STAGING: "20000000001", APP_URL: appUrl }),
      );
      expect(problemas).toEqual([expect.stringMatching(/^AUTH_DEV_LOGIN_STAGING: el host .* no es de staging/)]);
    },
  );

  it("en producción, con lista blanca, APP_URL tiene que ser https", () => {
    const problemas = problemasDe(() =>
      leerEntorno({
        NODE_ENV: "production",
        SESSION_SECRET: SECRETO,
        AUTH_DEV_LOGIN_STAGING: "20000000001",
        APP_URL: "http://cementeria-staging.ejemplo.invalid",
      }),
    );
    expect(problemas).toEqual([expect.stringMatching(/^APP_URL: .*https/)]);
  });

  it("en producción el request tiene que venir al host de APP_URL", () => {
    const e = leerEntorno({
      NODE_ENV: "production",
      SESSION_SECRET: SECRETO,
      APP_URL: "https://cementeria-staging.ejemplo.invalid",
      AUTH_DEV_LOGIN_STAGING: "20000000001",
    });
    expect(devLoginPara(e, "cementeria-staging.ejemplo.invalid")).not.toBeNull();
    expect(devLoginPara(e, "CEMENTERIA-STAGING.ejemplo.invalid")).not.toBeNull();
    expect(devLoginPara(e, "cementeria.ejemplo.invalid")).toBeNull();
    expect(devLoginPara(e, "otro-staging.ejemplo.invalid")).toBeNull();
  });

  it("en desarrollo no importa el host; deshabilitado, nunca", () => {
    expect(devLoginPara(leerEntorno({ SESSION_SECRET: SECRETO, AUTH_DEV_LOGIN: "1" }), "otra-pc")).not.toBeNull();
    expect(devLoginPara(leerEntorno({ SESSION_SECRET: SECRETO }), "localhost")).toBeNull();
  });
});

describe("leerEntorno: Migue (02/11/2026)", () => {
  it("sin nada: sin modelo, gpt-4o-mini, la URL de OpenRouter, 20 por persona y 300 entre todos, sin tablero", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO }).migue).toEqual({
      clave: null,
      modelo: "openai/gpt-4o-mini",
      url: "https://openrouter.ai/api/v1/chat/completions",
      topePersona: 20,
      topeGlobal: 300,
      tablero: null,
    });
  });

  it("toma la clave, el modelo, la URL (la de las pruebas, un servidor falso), los topes y el tablero", () => {
    const m = leerEntorno({
      SESSION_SECRET: SECRETO,
      OPENROUTER_API_KEY: "sk-or-clave-de-prueba-ficticia",
      OPENROUTER_MODEL: "anthropic/claude-haiku",
      OPENROUTER_URL: "http://127.0.0.1:4010/api/v1/chat/completions",
      MIGUE_TOPE_PERSONA: "5",
      MIGUE_TOPE_GLOBAL: "50",
      MIGUE_API_KEY: "clave-del-tablero-ficticia",
      MIGUE_DASHBOARD_URL: "https://tablero.ejemplo.test/",
    }).migue;
    expect(m).toEqual({
      clave: "sk-or-clave-de-prueba-ficticia",
      modelo: "anthropic/claude-haiku",
      url: "http://127.0.0.1:4010/api/v1/chat/completions",
      topePersona: 5,
      topeGlobal: 50,
      tablero: { clave: "clave-del-tablero-ficticia", url: "https://tablero.ejemplo.test" },
    });
  });

  it("valida sin repetir los valores: topes enteros positivos, modelo con proveedor, https en producción y el tablero completo", () => {
    const problemas = problemasDe(() =>
      leerEntorno({ SESSION_SECRET: SECRETO, MIGUE_TOPE_PERSONA: "0", MIGUE_TOPE_GLOBAL: "muchos", OPENROUTER_MODEL: "gpt-4o-mini", OPENROUTER_API_KEY: "sk-or-secreta-ficticia" }),
    );
    expect(problemas).toEqual([expect.stringMatching(/^OPENROUTER_MODEL: /), expect.stringMatching(/^MIGUE_TOPE_PERSONA: /), expect.stringMatching(/^MIGUE_TOPE_GLOBAL: /)]);
    expect(problemas.join(" ")).not.toContain("sk-or-secreta-ficticia");
    expect(
      problemasDe(() => leerEntorno({ NODE_ENV: "production", SESSION_SECRET: SECRETO, OPENROUTER_API_KEY: "sk-or-secreta-ficticia", OPENROUTER_URL: "http://proxy.ejemplo.test/v1" })),
    ).toEqual([expect.stringMatching(/^OPENROUTER_URL: en producción tiene que ser https/)]);
    expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, MIGUE_API_KEY: "clave-del-tablero-ficticia" }))).toEqual([
      expect.stringMatching(/^MIGUE_API_KEY y MIGUE_DASHBOARD_URL: van las dos juntas/),
    ]);
  });

  it("sin OPENROUTER_API_KEY arranca igual y deja el aviso en el log", () => {
    const aviso = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    validarEntornoAlIniciar({ SESSION_SECRET: SECRETO, DATABASE_URL: BASE });
    expect(aviso.mock.calls.map((c) => String(c[0]))).toContainEqual(expect.stringContaining('"evento":"entorno.migue_sin_modelo"'));
    aviso.mockClear();
    validarEntornoAlIniciar({ SESSION_SECRET: SECRETO, DATABASE_URL: BASE, OPENROUTER_API_KEY: "sk-or-clave-de-prueba-ficticia" });
    expect(aviso.mock.calls.map((c) => String(c[0]))).not.toContainEqual(expect.stringContaining("migue_sin_modelo"));
  });
});

describe("leerEntorno: renovación online (26/11/2026)", () => {
  it("sin RENOVACION_ONLINE_URL no hay renovación online, aunque esté DIM_URL", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO }).renovacionOnline).toBeNull();
    expect(leerEntorno({ SESSION_SECRET: SECRETO, DIM_URL: "https://dim.ejemplo.test/" }).renovacionOnline).toBeNull();
  });

  it("con el formulario, y la DIM si está", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO, RENOVACION_ONLINE_URL: "https://tramites.ejemplo.test/renovacion" }).renovacionOnline).toEqual({
      formularioUrl: "https://tramites.ejemplo.test/renovacion",
      dimUrl: null,
    });
    expect(
      leerEntorno({ SESSION_SECRET: SECRETO, RENOVACION_ONLINE_URL: "https://tramites.ejemplo.test/renovacion", DIM_URL: "https://dim.ejemplo.test/" })
        .renovacionOnline,
    ).toEqual({ formularioUrl: "https://tramites.ejemplo.test/renovacion", dimUrl: "https://dim.ejemplo.test/" });
  });

  it("solo https: son enlaces para el vecino", () => {
    expect(
      problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, RENOVACION_ONLINE_URL: "http://tramites.ejemplo.test/", DIM_URL: "no es una url" })),
    ).toEqual([expect.stringMatching(/^RENOVACION_ONLINE_URL: tiene que ser una URL https/), expect.stringMatching(/^DIM_URL: tiene que ser una URL https/)]);
  });
});

describe("leerEntorno: simulador de la renovación (30/11/2026)", () => {
  it("sin SIMULADOR_RENOVACION no hay simulador", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO }).simuladorRenovacion).toBeNull();
  });

  it("manual, sin búsqueda; prueba, con la búsqueda de datos ficticios", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "manual" }).simuladorRenovacion).toEqual({ busqueda: null });
    expect(leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "prueba" }).simuladorRenovacion).toEqual({ busqueda: "prueba" });
    expect(leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "base" }).simuladorRenovacion).toEqual({ busqueda: "base" });
  });

  it("otro valor no arranca", () => {
    expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "1" }))).toEqual([
      expect.stringMatching(/^SIMULADOR_RENOVACION: tiene que ser manual, prueba, base o dircem/),
    ]);
  });

  it("dircem (03/12/2026) exige la conexión a Dircem", () => {
    expect(problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "dircem" }))).toEqual([
      expect.stringMatching(/^SIMULADOR_RENOVACION: con dircem hacen falta DIRCEM_SUP_URL/),
    ]);
    const e = leerEntorno({ SESSION_SECRET: SECRETO, SIMULADOR_RENOVACION: "dircem", DIRCEM_SUP_URL: DIRCEM_URL, DIA_VISITANTE_CLAVE: "ab".repeat(32) });
    expect(e.simuladorRenovacion).toEqual({ busqueda: "dircem" });
    expect(e.dircem).toEqual({ url: DIRCEM_URL, claveVisitante: "ab".repeat(32), demo: true });
  });
});

const DIRCEM_URL = "postgresql://dia_lector_demo.ejemplo:clave@aws-0-sa-east-1.pooler.supabase.com:6543/postgres";

describe("leerEntorno: consulta a Dircem (03/12/2026)", () => {
  it("sin las variables no hay consulta", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO }).dircem).toBeNull();
  });

  it("una sola no arranca, y el error no muestra el valor", () => {
    const problemas = problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, DIRCEM_SUP_URL: DIRCEM_URL }));
    expect(problemas).toEqual([expect.stringMatching(/^DIRCEM_SUP_URL y DIA_VISITANTE_CLAVE: van las dos juntas/)]);
    expect(problemas.join(" ")).not.toContain("clave@");
  });

  it("fuera del pooler en modo transacción no arranca", () => {
    expect(
      problemasDe(() => leerEntorno({ SESSION_SECRET: SECRETO, DIRCEM_SUP_URL: DIRCEM_URL.replace(":6543", ":5432"), DIA_VISITANTE_CLAVE: "ab".repeat(32) })),
    ).toEqual([expect.stringMatching(/^DIRCEM_SUP_URL: tiene que ir al pooler/)]);
  });
});

describe("arranque (src/instrumentation.ts)", () => {
  it("validarEntornoAlIniciar exige además DATABASE_URL", () => {
    expect(problemasDe(() => validarEntornoAlIniciar({ SESSION_SECRET: SECRETO }))).toEqual([
      expect.stringMatching(/^DATABASE_URL/),
    ]);
    expect(validarEntornoAlIniciar({ SESSION_SECRET: SECRETO, DATABASE_URL: BASE }).nodeEnv).toBe("development");
  });

  it("en producción exige ADJUNTOS_DIR, absoluta (en desarrollo usa ./.data/adjuntos)", () => {
    const prod = { NODE_ENV: "production", SESSION_SECRET: SECRETO, DATABASE_URL: BASE };
    expect(problemasDe(() => validarEntornoAlIniciar(prod))).toEqual([expect.stringMatching(/^ADJUNTOS_DIR: falta/)]);
    expect(problemasDe(() => validarEntornoAlIniciar({ ...prod, ADJUNTOS_DIR: "datos/adjuntos" }))).toEqual([
      expect.stringMatching(/^ADJUNTOS_DIR: en producción tiene que ser una ruta absoluta/),
    ]);
    expect(validarEntornoAlIniciar({ ...prod, ADJUNTOS_DIR: "/var/lib/cementeria/adjuntos" }).produccion).toBe(true);
    expect(validarEntornoAlIniciar({ SESSION_SECRET: SECRETO, DATABASE_URL: BASE }).produccion).toBe(false);
  });

  it("con ADJUNTOS_ALMACEN=supabase no pide ADJUNTOS_DIR, pero sí SUPABASE_URL y SUPABASE_SECRET_KEY", () => {
    const prod = { NODE_ENV: "production", SESSION_SECRET: SECRETO, DATABASE_URL: BASE, ADJUNTOS_ALMACEN: "supabase" };
    expect(problemasDe(() => validarEntornoAlIniciar(prod))).toEqual([expect.stringMatching(/^SUPABASE_URL: falta/), expect.stringMatching(/^SUPABASE_SECRET_KEY: falta/)]);
    const completo = { ...prod, SUPABASE_URL: "https://abcdefghijklmnop.supabase.co", SUPABASE_SECRET_KEY: "sb_secret_0123456789abcdef" };
    expect(validarEntornoAlIniciar(completo).produccion).toBe(true);
  });

  it("en Vercel (producción): Storage y CRON_SECRET obligatorios; CRON_SECRET corto o DB_POOL_MAX raro, nunca", () => {
    const vercel = {
      NODE_ENV: "production",
      VERCEL: "1",
      SESSION_SECRET: SECRETO,
      DATABASE_URL: BASE,
      ADJUNTOS_ALMACEN: "supabase",
      SUPABASE_URL: "https://abcdefghijklmnop.supabase.co",
      SUPABASE_SECRET_KEY: "sb_secret_0123456789abcdef",
    };
    expect(problemasDe(() => validarEntornoAlIniciar(vercel))).toEqual([expect.stringMatching(/^CRON_SECRET: falta/)]);
    expect(validarEntornoAlIniciar({ ...vercel, CRON_SECRET: "c".repeat(40), DB_POOL_MAX: "3" }).produccion).toBe(true);
    expect(problemasDe(() => validarEntornoAlIniciar({ ...vercel, ADJUNTOS_ALMACEN: "disco", ADJUNTOS_DIR: "/tmp/a", CRON_SECRET: "c".repeat(40) }))).toEqual([
      expect.stringMatching(/^ADJUNTOS_ALMACEN: en Vercel/),
    ]);
    expect(problemasDe(() => validarEntornoAlIniciar({ ...vercel, CRON_SECRET: "corto", DB_POOL_MAX: "0" }))).toEqual([
      expect.stringMatching(/^CRON_SECRET: tiene que tener/),
      expect.stringMatching(/^DB_POOL_MAX/),
    ]);
    // Fuera de Vercel CRON_SECRET es opcional (las tareas las corre systemd).
    expect(validarEntornoAlIniciar({ NODE_ENV: "production", SESSION_SECRET: SECRETO, DATABASE_URL: BASE, ADJUNTOS_DIR: "/var/lib/cementeria/adjuntos" }).produccion).toBe(true);
  });

  it("register() termina el proceso en producción con AUTH_DEV_LOGIN definida", async () => {
    // next start atrapa el error de register() y sigue escuchando: por eso
    // register() mismo hace process.exit(1). Acá se simula para no matar el
    // worker de Vitest.
    const salir = vi.spyOn(process, "exit").mockImplementation((codigo?: string | number | null) => {
      throw new Error(`process.exit(${String(codigo)})`);
    });
    const consola = vi.spyOn(console, "error").mockImplementation(() => undefined);
    try {
      vi.stubEnv("NEXT_RUNTIME", "nodejs");
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("SESSION_SECRET", SECRETO);
      vi.stubEnv("DATABASE_URL", BASE);
      vi.stubEnv("ADJUNTOS_DIR", "/var/lib/cementeria/adjuntos");
      vi.stubEnv("AUTH_DEV_LOGIN", "1");
      await expect(register()).rejects.toThrow("process.exit(1)");
      expect(consola).toHaveBeenCalledWith(expect.stringMatching(/"arranque\.rechazado".*AUTH_DEV_LOGIN/));

      vi.stubEnv("AUTH_DEV_LOGIN", undefined);
      await expect(register()).resolves.toBeUndefined();
      expect(salir).toHaveBeenCalledTimes(1);
    } finally {
      salir.mockRestore();
      consola.mockRestore();
    }
  });

  it("en desarrollo register() relanza el error, que next dev muestra", async () => {
    vi.stubEnv("NEXT_RUNTIME", "nodejs");
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("SESSION_SECRET", "corto");
    vi.stubEnv("DATABASE_URL", BASE);
    await expect(register()).rejects.toThrow(/SESSION_SECRET/);
  });

  it("register() no hace nada fuera del runtime de Node", async () => {
    vi.stubEnv("NEXT_RUNTIME", "edge");
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("AUTH_DEV_LOGIN", "1");
    await expect(register()).resolves.toBeUndefined();
  });
});

describe("leerEntorno: ingreso de vecinos (CIDITUC_VECINOS)", () => {
  const BASE = {
    NODE_ENV: "production",
    SESSION_SECRET: SECRETO,
    APP_URL: "https://cementeria.ejemplo.invalid",
    CIDITUC_VECINOS: "1",
    CIDITUC_API_URL: "https://estadisticas.ejemplo.invalid:5000/",
    CIDITUC_CALLBACK_URL: "https://cementeria.ejemplo.invalid/auth/cidituc/callback",
  };

  it("apagado por defecto, y no prende el ingreso del personal", () => {
    expect(leerEntorno({ SESSION_SECRET: SECRETO }).ciditucVecinos).toBeNull();
    const e = leerEntorno(BASE);
    expect(e.cidituc).toBeNull();
    expect(e.ciditucVecinos).toEqual({
      loginUrl: "https://ciudaddigital.smt.gob.ar",
      apiUrl: "https://estadisticas.ejemplo.invalid:5000",
      clave: "cementeria",
    });
  });

  it.each([
    [{ CIDITUC_API_URL: undefined }, /^CIDITUC_API_URL: hace falta/],
    [{ CIDITUC_CALLBACK_URL: undefined }, /^CIDITUC_CALLBACK_URL: hace falta/],
    [{ CIDITUC_CALLBACK_URL: "https://cementeria.ejemplo.invalid/auth/callback" }, /la ruta tiene que ser/],
    [{ CIDITUC_CALLBACK_URL: "https://viejo.ejemplo.invalid/auth/cidituc/callback" }, /mismo sitio que APP_URL/],
    [{ CIDITUC_LOGIN_URL: "http://ciudaddigital.ejemplo.invalid" }, /^CIDITUC_LOGIN_URL: .*https/],
  ])("no arranca con %j", (cambio, problema) => {
    expect(problemasDe(() => leerEntorno({ ...BASE, ...cambio }))).toEqual([expect.stringMatching(problema)]);
  });
});
