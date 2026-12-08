#!/usr/bin/env bash
# Blue-green release of the site, run on the machine by the deploy job: `./deploy.sh <image>`.
# The new slot starts beside the live one; traffic moves only once it is healthy (docs/OPERATIONS.md).
set -euo pipefail
cd "$(dirname "$0")"

IMAGE=${1:?usage: deploy.sh <image>}
DRAIN_SECONDS=${DRAIN_SECONDS:-30}
KEEP_STATIC_DAYS=${KEEP_STATIC_DAYS:-14}
port() { [ "$1" = blue ] && echo 3010 || echo 3011; }
slot() { docker compose -p "web-$1" -f compose.yml "${@:2}"; }
proxy() { docker compose -p web-proxy -f proxy.yml "$@"; }
healthy() {
  for _ in $(seq 1 45); do curl -fsS -o /dev/null "http://127.0.0.1:$1/api/health" && return 0; sleep 2; done
  return 1
}

live=$(cat live/slot 2>/dev/null || echo none)
next=$([ "$live" = blue ] && echo green || echo blue)
mkdir -p live static

export WEB_IMAGE="$IMAGE" WEB_PORT="$(port "$next")"
# Tags are commit SHAs and never move, so an image already here is the right one.
slot "$next" up -d --pull missing --quiet-pull --force-recreate --remove-orphans
if ! healthy "$WEB_PORT"; then
  slot "$next" logs --tail 80 web
  slot "$next" down
  echo "The new release never became healthy; $live is still serving." >&2
  exit 1
fi

# Before the switch, so the new pages' own files are there when the first one is served.
docker cp "$(slot "$next" ps -q web):/app/.next/static/." static/

route() {
  printf 'reverse_proxy 127.0.0.1:%s {\n\tflush_interval -1\n}\n' "$1" > live/upstream.caddy.new
  mv live/upstream.caddy.new live/upstream.caddy
  if [ -z "$(proxy ps -q caddy)" ]; then
    proxy up -d
  else
    # A graceful reload: requests already on the old slot finish there.
    proxy exec -T caddy caddy reload --config /etc/caddy/Caddyfile
  fi
}
route "$WEB_PORT"
if ! healthy 3000; then
  [ "$live" != none ] && route "$(port "$live")"
  slot "$next" down
  echo "The proxy did not answer through $next; routed back to $live." >&2
  exit 1
fi
echo "$next" > live/slot
echo "Serving $IMAGE from $next."

if [ "$live" != none ]; then
  sleep "$DRAIN_SECONDS"
  slot "$live" down
fi
find static -type f -mtime +"$KEEP_STATIC_DAYS" -delete
