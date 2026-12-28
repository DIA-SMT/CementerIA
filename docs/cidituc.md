# Ingreso con CIDITuc (Ciudadano Digital)

Desde el 23/12/2026, con el mismo esquema de la Subasta solidaria y El San
Miguelino. Son dos ingresos que comparten el login, la clave (`cementeria`) y la
URL de regreso, cada uno con su interruptor y **los dos apagados** hasta
completar "Para prenderlo".

| | Personal (`CIDITUC_HABILITADO`) | Vecinos (`CIDITUC_VECINOS`) |
|---|---|---|
| Empieza en | `/login` → `/auth/ingresar` | `/tramites/ingresar` → `/auth/cidituc/inicio` |
| Se valida contra | `/usuarios/authStatusIA` (solo empleados) | `/usuarios/authStatus` |
| Quién entra | CUIL con alta activa en `/admin/usuarios` | cualquier cuenta activa |
| Sesión | `cem_sesion` | `cem_vecino`, dos horas |

```
… → ciudaddigital.smt.gob.ar/#/login?next=cementeria&state=<personal|vecino>-<uuid>
  → /auth/cidituc/callback?auth=<token>&state=… → GET {CIDITUC_API_URL}/usuarios/…
```

El login devuelve a una sola URL por aplicación, así que el callback distingue
los dos por el `state`, que tiene que coincidir con el de la cookie.

## El personal

- **Los permisos no vienen de CIDITuc.** El rol (administrador, operador,
  lectura) y el área son los cargados con ese CUIL en `/admin/usuarios`. Sin
  alta o con el usuario inactivo, va a `/sin-acceso`, que le muestra su CUIL
  para que pida el alta.
- **El primer ingreso vincula** la cuenta de CIDITuc con el usuario. Otra cuenta
  con el mismo CUIL se rechaza (`cidituc_distinto`).
- **Siempre pide la contraseña de CIDITuc** (`?logout=1` a la ida): el login
  guarda la sesión en el navegador y en una computadora compartida entraría el
  siguiente con la cuenta del anterior. Salir también cierra Ciudad Digital.
- **La contraseña propia sigue**, plegada en "Ingresar con contraseña", por si
  CIDITuc no responde. A quien entra con CIDITuc no se le exige cambiar la
  temporal del alta.

## Los vecinos

- **Para qué:** con el ingreso prendido, buscar en
  `/tramites/simulador-renovacion` pide haber ingresado (la página no muestra el
  formulario y la acción lo controla en el servidor). Los requisitos y el resto
  del sitio se ven sin ingresar.
- **La sesión:** cookie `cem_vecino` (`__Host-` en producción), firmada,
  httpOnly, dos horas fijas. Lleva el id de Cidituc, el CUIL, el nombre y el
  apellido. No se guarda nada en la base y el token de Cidituc se descarta.
- **Nunca entra al panel:** es otra cookie, con otra audiencia de firma.
- **Salir** cierra también Ciudad Digital en ese navegador (`?logout=1`), que si
  no deja entrar al siguiente sin contraseña.

### Lo que todavía no comprueba

- **Que sea el titular.** La consulta de Dircem no devuelve el titular ni su
  documento. Con ese dato (o un sí/no de ellos para un DNI) se compara con el CUIL.
- **El nivel 2.** En el código del backend que tenemos de referencia,
  `authStatus` devuelve la ficha de la persona y no vimos un campo con el nivel.
  Hay que preguntarle al equipo de Cidituc.

## Para prenderlo

1. **Dominio.** `cementeria.smt.gob.ar` (o el que se elija) apuntando a la VPS,
   en nginx, con certificado y en `APP_URL` (docs/despliegue-vps.md, sección 9).
   No conviene anotar el de sslip.io: su DNS es de un tercero y a esa dirección
   llegan los tokens.
2. **El login** (repo `cidituc`, `src/routes/PrivateRoute.jsx`): el cambio de
   abajo, por PR a `master`; lo publica el equipo de Cidituc. Se comprueba en el
   bundle **publicado**, no en el repo:

   ```bash
   B=$(curl -s https://ciudaddigital.smt.gob.ar/ | grep -oE '/assets/index-[^"]+\.js' | head -1)
   curl -s "https://ciudaddigital.smt.gob.ar$B" | grep -oE 'https://cementeria[a-z0-9.-]*/auth/cidituc/callback'
   ```
3. **nginx de la VPS.** El log de acceso guarda la query, y la del callback trae
   el token. Antes de `location /` (y repetir ahí sus `proxy_set_header`):

   ```nginx
   location = /auth/cidituc/callback {
       access_log off;
       error_log /var/log/nginx/cementeria.error.log crit;
       proxy_pass http://127.0.0.1:3019;
       proxy_http_version 1.1;
       proxy_set_header Host              $host;
       proxy_set_header X-Real-IP         $remote_addr;
       proxy_set_header X-Forwarded-For   $proxy_add_x_forwarded_for;
       proxy_set_header X-Forwarded-Proto $scheme;
       proxy_set_header X-Forwarded-Host  $host;
   }
   ```
4. **Variables** en `/srv/cementeria/compartido/.env` y `pm2 reload cementeria`:

   ```
   CIDITUC_HABILITADO=1
   CIDITUC_VECINOS=1
   CIDITUC_LOGIN_URL=https://ciudaddigital.smt.gob.ar
   CIDITUC_API_URL=https://estadisticas.smt.gob.ar:5000
   CIDITUC_CALLBACK_URL=https://cementeria.smt.gob.ar/auth/cidituc/callback
   CIDITUC_CLAVE_APP=cementeria
   ```

   Si la URL de regreso no es de `APP_URL` o le falta la ruta, la app no arranca
   y dice cuál es el problema.
5. **Probar** los dos ingresos y Salir con una cuenta real. El del personal, con
   un administrador que tenga su CUIL dado de alta, antes de avisarle al resto.

## El cambio en el login

```jsx
// En local, VITE_APP_CEMENTERIA_CALLBACK_URL apunta a CementerIA de la computadora.
const CALLBACK_CEMENTERIA =
  import.meta.env.VITE_APP_CEMENTERIA_CALLBACK_URL ||
  `https://cementeria.smt.gob.ar/auth/cidituc/callback`;
```

y antes del `else if (localStorage.getItem("token"))` final:

```jsx
} else if (nextParam == "cementeria" && queryParams.get("salir") == "1") {
  // Cierre de sesión desde CementerIA: App.jsx ya borró el token (?logout=1).
  window.location.href = new URL("/", CALLBACK_CEMENTERIA).toString();
} else if (nextParam == "cementeria" && localStorage.getItem("token")) {
  const token = localStorage.getItem("token");
  const url = new URL(CALLBACK_CEMENTERIA);
  url.searchParams.append("auth", token);
  // CementerIA lo compara con el que guardó al mandar a la persona acá (protección CSRF).
  const state = queryParams.get("state");
  if (state) url.searchParams.append("state", state);
  window.location.href = url.toString();
}
```

## Probarlo en local

El login publicado vuelve al sitio de producción. Hay que correr el repo
`cidituc` con ese cambio (`npm run dev -- --port 5175`) y
`VITE_APP_RUTA_BACK=https://estadisticas.smt.gob.ar:5000` y
`VITE_APP_CEMENTERIA_CALLBACK_URL=http://localhost:3000/auth/cidituc/callback`,
y CementerIA con `CIDITUC_HABILITADO=1`, `CIDITUC_VECINOS=1`, `CIDITUC_LOGIN_URL=http://localhost:5175`
y `CIDITUC_CALLBACK_URL=http://localhost:3000/auth/cidituc/callback`.

Sin cuenta: en `localhost:5175`, un `localStorage.token` inventado de más de 20
caracteres tiene que volver como `error=token_invalido` (el backend respondió
401), y el reintento tiene que borrarlo.
