# Consulta a la base de Dircem

> 03/12/2026. La Dirección de Cementerios (Dircem) entregó el acceso de consulta a
> sus datos oficiales (contrato `dia_v1.1`, kit de referencia `dia-consulta-kit`
> 1.1.0, instructivo v1.2). Esto es cómo quedó integrado en CementerIA, que corre
> en la VPS y no en Vercel como supone la entrega.
>
> El material de la entrega (instructivo, guía, acta, `.7z` con las credenciales)
> es **reservado**: no se commitea. Queda fuera del repositorio, en la carpeta del
> responsable de la DIA.

## Qué es

Dircem publica sus datos de monumentos en un proyecto Supabase propio (São
Paulo). CementerIA **no lee tablas**: llama a cinco funciones del esquema
`dia_v1`, con un usuario que solo puede ejecutarlas. Cada función valida, aplica
los límites por visitante, audita y devuelve un JSON. No hay nombres de
titulares ni de solicitantes.

| Función | Para qué |
|---|---|
| `dia_v1.buscar_padron(p_visitante, p_padron)` | Por Nº de padrón |
| `dia_v1.buscar_nomenclatura(p_visitante, cementerio, tipo, cuadro, zona, lote)` | Por ubicación |
| `dia_v1.buscar_expediente(p_visitante, 'número/aa')` | Por expediente de Dircem |
| `dia_v1.ficha(p_visitante, p_ref)` | El detalle, con la `ref` de la búsqueda (vence a los 15 min) |
| `dia_v1.estado()` | «Datos al» y la versión del contrato |

## Dónde está en el código

| Pieza | Qué hace |
|---|---|
| `src/lib/dircem/contrato.ts` | Tipos, validación, llamadas parametrizadas, interpretación del sobre y **lista de campos permitidos** (`limpiarBusqueda`, `limpiarFicha`, `limpiarEstado`): al navegador llega solo lo que el contrato define, aunque la base agregue campos. |
| `src/lib/dircem/visitante.ts` | `p_visitante`: HMAC-SHA256 de la IP con `DIA_VISITANTE_CLAVE` (IPv6 por /64). La IP sale de `X-Real-IP`, que nginx pisa con `$remote_addr`. Dircem nunca la recibe. |
| `src/lib/dircem/conexion.ts` | Pool de `pg` (2 conexiones) al pooler en modo transacción, TLS verify-full, sin prepared statements, una sentencia por llamada. Los errores se loguean solo con su código. `server-only`. |
| `src/lib/dircem/config.ts`, `ca.ts` | Validación de las variables y lectura de la CA. |
| `src/lib/dircem/simulador.ts` | La fuente `dircem` del simulador de la renovación. |
| `src/app/api/dircem/{buscar,ficha,estado}` | Las únicas puertas a los datos de Dircem. Abiertas (fuera del proxy de sesión), con el control de origen de `/api/migue`. Sin configuración, 404. |
| `src/app/(publico)/consulta/sepulturas` | La página pública: buscar por padrón, ubicación o expediente, ver la ficha y el historial, «Datos al», cuenta regresiva con el 429. |

### Diferencias con el kit de referencia

- **VPS en vez de Vercel.** No van `vercel.json` (`gru1`) ni
  `outputFileTracingIncludes`: `next start` corre en `/srv/cementeria/actual`
  con el repositorio entero.
- **Los encabezados de seguridad no se copian.** El kit pone
  `X-Frame-Options: DENY`; CementerIA usa `SAMEORIGIN` (el visor de adjuntos es
  un iframe) y los pone nginx. `no-store` y `no-referrer` ya salen de
  `next.config.ts` para `/consulta/*`, y las rutas de la API mandan `no-store`.
- **Lista de campos permitidos** en las respuestas (el kit reenviaba el sobre
  entero menos `status` y `codigo`), y el `detail` de la base no se reenvía.
- **Control de origen** en los POST (`envioDelMismoSitio`), como `/api/migue`.
- **La CA** es la misma `certs/supabase-prod-ca-2021.crt` del repositorio: la
  `supabase-ca.crt` de Dircem es idéntica (SHA-256 `7007…F3B7`).

## Variables

| Variable | Desarrollo (`.env.local`) | VPS (`/srv/cementeria/compartido/.env`) |
|---|---|---|
| `DIRCEM_SUP_URL` | acceso de prueba: empieza con `postgresql://dia_lector_demo.` | acceso de producción: empieza con `postgresql://dia_lector.` |
| `DIA_VISITANTE_CLAVE` | `openssl rand -hex 32` | **otra**, generada en el servidor |
| `SIMULADOR_RENOVACION` | `dircem` (opcional) | `dircem`, cuando se publique |
| `DIRCEM_SUP_CA_FILE` | no hace falta | no hace falta (por defecto `certs/supabase-prod-ca-2021.crt`, relativo a `/srv/cementeria/actual`) |

Van las dos primeras o ninguna; si algo está mal la app no arranca y el log
dice la variable y la regla, nunca el valor. Con `dia_lector_demo` en
producción arranca, pero deja `entorno.dircem_demo_en_produccion` en el log.

Las credenciales vienen en `.env` dentro de los `.7z`. Se copian al `.env` que
corresponde y al gestor de contraseñas, y se borran los `.7z` y los `.env`
extraídos. Nunca en el repositorio, en un chat ni en un correo.

## Probar en la computadora

1. En `.env.local`: `DIRCEM_SUP_URL` (prueba), `DIA_VISITANTE_CLAVE` y, si se
   quiere el simulador, `SIMULADOR_RENOVACION=dircem`.
2. `npm run dev` y abrir:
   - `/api/dircem/estado` → `"estado":"ok"`, `"contrato":"dia_v1.1"`.
   - `/consulta/sepulturas`: las búsquedas del Anexo de la guía de Dircem (por
     padrón, ubicación y expediente) llevan a la ficha indicada, y abajo dice
     «Datos al» con una fecha reciente.
   - `/tramites/simulador-renovacion`: el padrón de la ficha del Jardín del
     Anexo trae la sección y el último vencimiento.
3. Muchas búsquedas seguidas: «Servidor ocupado» con cuenta regresiva; al
   terminar vuelve a andar.

En `next dev` no hay nginx ni `X-Real-IP`: todas las consultas cuentan como un
mismo visitante (`0.0.0.0`). Es a propósito: sin IP el límite es más estricto.

## Publicar en la VPS

1. En el servidor: `openssl rand -hex 32` para `DIA_VISITANTE_CLAVE` y, en
   `compartido/.env`, las dos variables con el acceso de **producción**. Si se
   quiere el simulador con Dircem, `SIMULADOR_RENOVACION=dircem`.
2. Desplegar como siempre (`docs/despliegue-vps.md`, sección 10) o, si el
   código ya está, `sudo -u cementeria pm2 reload cementeria`.
3. **Una sola** prueba de la conexión de producción:
   `curl -fsS https://<dominio>/api/dircem/estado` → `"estado":"ok"`. Si falla,
   **no repetir**: varios intentos con una contraseña mal cargada bloquean al
   usuario desde la IP de la VPS por un rato. Revisar el valor (completo, sin
   espacios ni saltos de línea) y avisar a Dircem antes de volver a probar.
4. Una búsqueda del Anexo desde `/consulta/sepulturas` y pasarle a Dircem la
   fecha y la hora, para el acta.

## Mantenimiento

- **Vencimiento.** Los accesos vencen el **01/03/2027** (90 días). Dircem avisa
  10 días antes y entrega los nuevos igual: se cambia `DIRCEM_SUP_URL` en el
  `.env` y `pm2 reload cementeria`.
- **Filtración.** Ante la sospecha de que una credencial se filtró, avisar a
  Dircem **en el momento**: la corta sin afectar otros servicios.
- **«Datos al» con más de 2 horas** (`estado: "degradado"`): avisar a Dircem;
  el sitio sigue mostrando los últimos datos.
- **Cambios del contrato.** `dia_v1` no cambia de firma; puede sumar campos, que
  acá se ignoran hasta agregarlos a `contrato.ts`. Un cambio incompatible sería
  `dia_v2`, con 90 días de convivencia.
- **Logs.** `journalctl`/`registros/*.log`: `dircem.error` con la operación y el
  código. Nunca la conexión, la IP, `p_visitante` ni la `ref`.

## Pendiente con Dircem

- El acta habla de Vercel (Production/Preview, región `gru1`, «primera consulta
  desde Vercel»). Hay que corregirla para la VPS antes de firmarla.
- La huella SHA-256 del zip falta en el acta.
