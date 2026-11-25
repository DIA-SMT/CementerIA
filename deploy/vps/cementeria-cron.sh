#!/bin/bash
# Corre una tarea programada de CementerIA en la VPS (docs/despliegue-vps.md,
# paso 7). Hace lo mismo que Vercel Cron con vercel.json: un GET a
# /api/cron/<tarea> con `Authorization: Bearer <CRON_SECRET>`.
#
#   cementeria-cron.sh avisos | historial | adjuntos-tmp
#
# Va en /usr/local/bin/cementeria-cron.sh y lo llama /etc/cron.d/cementeria
# como el usuario cementeria, que puede leer compartido/.env. Va directo al
# puerto de la app, sin pasar por nginx (sin su límite de 60 s: historial y
# avisos pueden tardar más). El secreto no queda en la línea de comandos (ps):
# curl lee el encabezado de la entrada estándar.
set -euo pipefail
cd /

PUERTO=3010
ENV_ARCHIVO=/srv/cementeria/compartido/.env

tarea="${1:-}"
case "$tarea" in
  avisos | historial | adjuntos-tmp) ;;
  *) echo "uso: $0 avisos|historial|adjuntos-tmp" >&2; exit 2 ;;
esac

# CRON_SECRET=valor o CRON_SECRET="valor"; si se repite, gana la última.
secreto=$(sed -n 's/^CRON_SECRET=//p' "$ENV_ARCHIVO" | tail -n 1 | sed -e 's/^"\(.*\)"$/\1/' -e "s/^'\(.*\)'\$/\1/")
if [ -z "$secreto" ]; then
  echo "$(date -Is) $tarea: falta CRON_SECRET en $ENV_ARCHIVO" >&2
  exit 1
fi

printf '%s ' "$(date -Is) $tarea:"
printf 'Authorization: Bearer %s\n' "$secreto" |
  curl -fsS --max-time 330 -H @- "http://127.0.0.1:$PUERTO/api/cron/$tarea"
echo
