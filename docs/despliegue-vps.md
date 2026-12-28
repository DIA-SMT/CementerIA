# Despliegue de CementerIA en la VPS de la Dirección

Cómo pasar la app de Vercel a la VPS (`195.35.42.168`). Sigue la guía general
"Migrar proyectos a la VPS" de la Dirección y anota solo lo propio de
CementerIA. Los comandos van como root por SSH. Los archivos de configuración
están en [`deploy/vps/`](../deploy/vps/) y llegan al servidor con el clon, así
que no hace falta pegarlos por SSH (PowerShell rompe las comillas).

## 0. Qué se muda y qué no

Por ahora **solo la app** (el "front": páginas, Server Actions y `/api/*`).
**La base y los archivos siguen en Supabase**, igual que con Vercel:

```
Navegador ──https──► nginx (VPS) ──► next start en 127.0.0.1:3019 (pm2)
                                        ├─ Session pooler (5432, TLS con la CA de Supabase) ──► Postgres de Supabase
                                        └─ Storage (clave secreta) ──► buckets adjuntos y sitio-publico
Navegador ──PUT con URL firmada──► Supabase Storage (subida directa, como en Vercel)
cron del servidor ──► /api/cron/* (lo que hacía Vercel Cron)
```

Por eso, de la guía general **no van** el paso 2 (base local), el 9 (respaldo
de la base local) ni la rotación de claves del `.env` viejo. Las migraciones
se siguen aplicando desde la PC del admin, contra Supabase
([despliegue.md](despliegue.md), sección 18).

| Dato | Valor |
|---|---|
| Nombre corto (usuario, carpeta) | `cementeria` |
| Puerto | `3019`. La tabla del 18/11/2026 daba el 3010, pero el 25/11 ya lo usaba sitrepe; el 3019 no estaba en escucha ni en ninguna configuración. Si alguna vez cambia, cambiarlo en los tres archivos de `deploy/vps/`. |
| Repositorio | `DIA-SMT/CementerIA` (público: el clon no pide credenciales) |
| Dominio | `cementeria.smt.gob.ar` (desde el 28/12/2026). El provisorio, `cementeria.195-35-42-168.sslip.io`, redirige a él |

```sh
# El puerto no tiene que aparecer en ninguno de los dos:
ss -ltnp | grep ':3019 '
grep -rn 3019 /etc/nginx/sites-available /srv/*/ecosystem.config.js
```

## 1. Usuario y carpetas

Igual que en la guía (paso 1), con `chmod 751` (sin el 1 final, los estilos dan 403):

```sh
adduser --system --group --home /srv/cementeria --shell /bin/bash cementeria
mkdir -p /srv/cementeria/{versiones,compartido,registros}
chown -R cementeria:cementeria /srv/cementeria
chmod 751 /srv/cementeria
chmod 750 /srv/cementeria/compartido
```

## 2. Variables de entorno

```sh
install -o cementeria -g cementeria -m 600 /dev/null /srv/cementeria/compartido/.env
nano /srv/cementeria/compartido/.env
```

Son casi las mismas que en Vercel ([despliegue-vercel.md](despliegue-vercel.md),
sección 5). Cambian estas:

| Variable | Valor en la VPS | Por qué |
|---|---|---|
| `DATABASE_URL` | la de `cementeria_app` por el **Session pooler**: `postgresql://cementeria_app.blkqkevgsorfflolxiah:<clave>@aws-1-sa-east-1.pooler.supabase.com:5432/postgres` | Un proceso que vive siempre, como el servidor municipal (sección 18.5). Es la misma URL de Vercel con el puerto `5432` en vez de `6543`. |
| `DB_POOL_MAX` | no va (5 por defecto) | El `3` era por instancia de función de Vercel. |
| `DATABASE_CA_FILE` | `/srv/cementeria/actual/certs/supabase-prod-ca-2021.crt` | El certificado está versionado; reemplaza a `DATABASE_CA_PEM`, que es multilínea. |
| `ENCABEZADOS_SEGURIDAD` | **no va** | Los encabezados de seguridad los pone nginx (paso 6). Con `app`, Next los repetiría. |
| `SESSION_SECRET` | **nuevo**: `openssl rand -base64 48` | Uno por entorno. Al pasar al servidor, todos vuelven a iniciar sesión una vez. |
| `CRON_SECRET` | **nuevo**: `openssl rand -base64 48` | Lo usa el cron del servidor (paso 7). |
| `SUPABASE_SECRET_KEY` | **una nueva**, `cementeria-vps` (Supabase → Settings → API Keys → Secret keys) | Una por entorno: si se filtra, se revoca sin tocar Vercel. |
| `APP_URL` | ver la sección 9 antes de elegirla | Es la base del QR de la carátula. |

Las demás se copian de Vercel tal cual: `CLAVE_POLITICA=estricta`,
`CIDITUC_HABILITADO=0`, `CIDITUC_VECINOS=0` (para prenderlos, primero
[cidituc.md](cidituc.md)), `ADJUNTOS_ALMACEN=supabase`, `SUPABASE_URL` y, si están,
las de Migue (`OPENROUTER_API_KEY`, `MIGUE_API_KEY`, `MIGUE_DASHBOARD_URL`, …).
`PERFILES_PRUEBA_CUILS`, solo si todavía se está probando.
`RENOVACION_ONLINE_URL` y `DIM_URL` (opcionales, https), cuando la Dirección
tenga los enlaces de la renovación online (`.env.example`); se toman con
`pm2 reload cementeria`, sin recompilar. `SIMULADOR_RENOVACION=manual`
(opcional), cuando la Dirección valide los importes del simulador de la
renovación, o `base` para buscar en las concesiones que cargue en
/admin/concesiones (migración `*_concesiones`); nunca `prueba` en
producción: son datos ficticios.
`DIRCEM_SUP_URL` y `DIA_VISITANTE_CLAVE` (03/12/2026, opcionales, las dos
juntas): la consulta a la base oficial de Dircem, con el acceso de
**producción** (`dia_lector`) y una clave generada acá con `openssl rand -hex 32`;
con ellas, `SIMULADOR_RENOVACION=dircem`. La primera prueba de la conexión,
**una sola vez**: ver [dircem.md](dircem.md), "Publicar en la VPS".

No van: `NODE_ENV` (la pone pm2), `TZ` (también), `ADJUNTOS_DIR`,
`MIGRATE_DATABASE_URL`, `SUPABASE_ADMIN_URL`, `ADMIN_INICIAL_*`,
`AUTH_DEV_LOGIN*` (con `AUTH_DEV_LOGIN` la app no arranca) ni `VERCEL`.

Los secretos se generan **en el servidor**, nunca se pegan de un chat. Si falta
o sobra algo, la app no arranca y `registros/salida.log` muestra
`arranque.rechazado` con la variable y la regla, nunca el valor.

## 3. Primer despliegue

Como la guía (paso 4). `npm ci` ya corre `prisma generate` (el `postinstall`):

```sh
cd /srv/cementeria
SHA=$(git ls-remote https://github.com/DIA-SMT/CementerIA.git HEAD | cut -c1-7)
VER=versiones/$(date +%Y%m%d-%H%M%S)-$SHA
sudo -u cementeria git clone --depth 1 https://github.com/DIA-SMT/CementerIA.git "$VER"
cd "$VER"
sudo -u cementeria ln -s ../../compartido/.env .env
sudo -u cementeria npm ci
sudo -u cementeria npm run build
cd /srv/cementeria
ln -sfn "$PWD/$VER" actual
```

`next.config.ts` deja también `.next/standalone` (es para el paquete del
servidor municipal); en la VPS no se usa.

## 4. Antes de arrancar: migraciones al día

La base de Supabase tiene que tener todas las migraciones del commit que se
despliega. Desde la PC del admin: `npm run supabase:preparar` (aplica solo lo
nuevo). Con Vercel andando ya deberían estar.

## 5. pm2

```sh
cd /srv/cementeria   # nunca desde /root: trampa del EACCES
cp actual/deploy/vps/ecosystem.config.js /srv/cementeria/
chown cementeria:cementeria /srv/cementeria/ecosystem.config.js
sudo -u cementeria pm2 start /srv/cementeria/ecosystem.config.js
sudo -u cementeria pm2 save
pm2 startup systemd -u cementeria --hp /srv/cementeria
systemctl enable --now pm2-cementeria
ss -ltnp | grep ':3019 '   # tiene que decir 127.0.0.1:3019
curl -fsS http://127.0.0.1:3019/api/salud   # {"estado":"ok",…,"base":"ok"}
```

Si `base` no da `ok`, revisar `DATABASE_URL` y `DATABASE_CA_FILE`.

## 6. nginx y certificado

```sh
cp /srv/cementeria/actual/deploy/vps/nginx-cementeria.conf /etc/nginx/sites-available/cementeria
ln -s /etc/nginx/sites-available/cementeria /etc/nginx/sites-enabled/cementeria
nginx -t && systemctl reload nginx
certbot --nginx -d cementeria.smt.gob.ar
```

Después, en el bloque 443 que escribió certbot, lo mismo que en la guía:
`listen 443 ssl http2;` (no `http2 on;`), `client_max_body_size 12M;`, el
`location /_next/static/` con `alias /srv/cementeria/actual/.next/static/;` y
el `location /` con las cabeceras de proxy. Dos de esas cabeceras no pueden
faltar (`src/lib/auth/red.ts`): **`Host $host`**, porque sin ella los
formularios del login y Salir responden 403 (comparan `Origin` con `Host`), y
**`X-Real-IP $remote_addr`**, porque de ahí saca la app la IP de la auditoría
y del tope de Migue. `12M` alcanza: los adjuntos y las fotos suben directo
a Supabase, no pasan por nginx.

**Encabezados de seguridad.** Los pone nginx con el snippet del servidor
municipal, incluido en el bloque 443 (a nivel `server`, no en una `location`):

```sh
install -m 644 /srv/cementeria/actual/deploy/nginx/snippets/cementeria-seguridad.conf /etc/nginx/snippets/
# y en el bloque 443, debajo de client_max_body_size:
#     include snippets/cementeria-seguridad.conf;
```

No es opcional. La VPS tiene un `/etc/nginx/conf.d/seguridad-panel.conf` de
otro proyecto que agrega `X-Frame-Options: DENY` a todo sitio que no declare
sus propios `add_header`, y con `DENY` el visor de adjuntos (un `<iframe>` del
mismo sitio) no carga. Declararlos en el `server` corta esa herencia sin tocar
el archivo global. Por la misma razón, ninguna `location` del sitio usa
`add_header`. Después, `nginx -t && systemctl reload nginx`, y en
`curl -sI https://<dominio>/login` cada encabezado tiene que salir **una sola
vez**, con `X-Frame-Options: SAMEORIGIN`.

## 7. Tareas programadas

Lo que hacía Vercel Cron (`vercel.json`) lo hace el cron del servidor, con el
usuario `cementeria`:

```sh
install -m 755 /srv/cementeria/actual/deploy/vps/cementeria-cron.sh /usr/local/bin/cementeria-cron.sh
install -m 644 /srv/cementeria/actual/deploy/vps/cron.d-cementeria /etc/cron.d/cementeria
timedatectl | grep 'Time zone'   # si es UTC, corregir las horas de /etc/cron.d/cementeria
cd /srv/cementeria && sudo -u cementeria /usr/local/bin/cementeria-cron.sh adjuntos-tmp
# → {"ok":true,"tarea":"adjuntos_tmp",…}
```

Las salidas quedan en `/srv/cementeria/registros/cron.log`. Las tres tareas son
idempotentes: no pasa nada si mientras dure la transición también las corre
Vercel.

## 8. Verificación

Las tres pruebas de la guía (paso 7) con `D=cementeria.smt.gob.ar`:
la portada en 200, su CSS en 200 y `/.env`, `/.env.local`, `/.git/config` y
`/package.json` **sin su contenido**. En CementerIA no dan 404 sino 303 a
`/login?volver=…`: toda ruta que no es pública pasa por el proxy de sesión
(`src/proxy.ts`), y sin sesión redirige. Lo que importa es que no haya un 200.
Además, lo de [despliegue-vercel.md](despliegue-vercel.md), sección 9:

1. `curl -fsS https://$D/api/salud` → `"base":"ok"`.
2. `curl -sI https://$D/login`: `strict-transport-security`, `x-frame-options:
   SAMEORIGIN`, `content-security-policy`, etc., cada uno una sola vez, y
   **sin** `x-powered-by`.
3. Ingresar con el admin. En Admin → Auditoría, el ingreso con **la IP real**
   (si sale `127.0.0.1`, falta `X-Real-IP` en nginx).
4. Un adjunto de prueba de unos 9 MB y una foto del sitio: suben, se ven y no
   queda nada en `tmp/` de Storage.
5. `curl -i https://$D/api/cron/avisos` sin encabezado → 401.
6. Mirarlo en el navegador, con y sin sesión (la página pública, `/tramites`,
   la consulta y Migue).
7. Reiniciar el servidor (cuando se pueda) y comprobar que la app vuelve sola.

## 9. El pase

- **Dominio definitivo.** `cementeria.smt.gob.ar`, desde el 28/12/2026, con su propio
  certificado (certbot lo renueva y recarga nginx) y en `APP_URL`, que es la
  dirección del QR de las carátulas.
- **El provisorio redirige** con la misma ruta: siguen andando los QR ya
  impresos con él, y el ingreso con CIDITuc empieza y termina en el mismo
  dominio (la cookie del `state` es de cada uno). No borrarlo.
- **El regreso de CIDITuc** (`location = /auth/cidituc/callback`) va sin registro
  de acceso: la query trae el token ([cidituc.md](cidituc.md)).
- **Apagar Vercel** recién cuando la sección 8 dé todo bien. Primero los crons
  (borrarlos de `vercel.json` o pausar el proyecto) y después el proyecto. Al
  final, revocar en Supabase la clave secreta `cementeria-vercel`.
- **Sesiones.** Con el `SESSION_SECRET` nuevo, cada usuario inicia sesión de
  nuevo una vez. Avisarle a la Dirección.

## 10. Despliegues siguientes

Como la guía (paso 8): una versión nueva, `npm ci`, `npm run build`, mover
`actual` y `sudo -u cementeria pm2 reload cementeria`. Volver atrás es mover el
enlace. Si el commit trae una migración: **primero la migración** en Supabase
y después el despliegue (la versión vieja convive con la migración nueva; al
revés, no).

Si cambian los archivos de `deploy/vps/`, copiarlos de nuevo a su lugar (pasos
5 a 7): no se actualizan solos con el enlace `actual`.
