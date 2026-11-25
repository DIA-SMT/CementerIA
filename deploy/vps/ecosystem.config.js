// pm2 de CementerIA en la VPS de la Dirección (docs/despliegue-vps.md, paso 5).
// Se copia a /srv/cementeria/ecosystem.config.js (fuera de las versiones).
//
// `next start` y no el server.js de standalone: en la VPS se compila con el
// node_modules completo (npm ci), como el resto de los proyectos del servidor,
// y `next start` lee solo el .env de la carpeta (el enlace a compartido/.env).
// El puerto se repite en deploy/vps/nginx-cementeria.conf y en
// deploy/vps/cementeria-cron.sh: si cambia, cambia en los tres.
module.exports = {
  apps: [
    {
      name: "cementeria",
      cwd: "/srv/cementeria/actual",
      script: "node_modules/next/dist/bin/next",
      // -H: solo en 127.0.0.1. Sin eso, next escucha en todas las interfaces.
      args: "start -p 3010 -H 127.0.0.1",
      env: {
        NODE_ENV: "production",
        // La app no depende de la zona del proceso, pero así la pide la
        // sección 6 de la propuesta (igual que deploy/systemd/cementeria.service).
        TZ: "America/Argentina/Tucuman",
        NEXT_TELEMETRY_DISABLED: "1",
      },
      // Si el entorno no sirve, la app termina con código 1 al arrancar
      // (src/lib/arranque.ts, `arranque.rechazado` en el log). Sin tope, pm2 la
      // reiniciaría para siempre.
      min_uptime: "10s",
      max_restarts: 10,
      max_memory_restart: "700M",
      // Next termina los requests en curso al recibir SIGTERM.
      kill_timeout: 30000,
      error_file: "/srv/cementeria/registros/error.log",
      out_file: "/srv/cementeria/registros/salida.log",
    },
  ],
};
