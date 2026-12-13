#!/usr/bin/env bash
# One-time, idempotent: `sudo ./setup.sh [staging]` after infra/worker/provision.sh. Creates the directory
# and an env file of empty values to fill in (docs/OPERATIONS.md, Deploy); never holds a secret.
set -euo pipefail

DEPLOY_USER=${DEPLOY_USER:-ubuntu}
case "${1:-production}" in
  production) WEB_DIR=/opt/web APP_ENV=production ORIGIN=https://www.bhendi-bazaar.com BLOCK=;;
  # Staging never asks to be indexed; its own database is checked by staging-worker.yml.
  staging) WEB_DIR=/opt/web-staging APP_ENV=preview ORIGIN=https://dev.bhendi-bazaar.com BLOCK=1;;
  *) echo "Usage: sudo $0 [production|staging]" >&2; exit 1;;
esac

if [ "$(id -u)" -ne 0 ]; then
  echo "Run as root: sudo $0" >&2
  exit 1
fi

install -d -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0750 "$WEB_DIR"
install -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0640 "$(dirname "$0")/compose.yml" "$WEB_DIR/compose.yml"

if [ ! -f "$WEB_DIR/.env" ]; then
  # Every name the site reads at runtime (.env.example section 1), values left for you to fill.
  install -o "$DEPLOY_USER" -g "$DEPLOY_USER" -m 0600 /dev/null "$WEB_DIR/.env"
  cat >"$WEB_DIR/.env" <<ENV
APP_ENV=$APP_ENV
# The POOLED string (pooled.db.prisma.io) for the running site.
DATABASE_URL=
NEXTAUTH_SECRET=
NEXTAUTH_URL=$ORIGIN
NEXT_PUBLIC_APP_URL=$ORIGIN
GOOGLE_CLIENT_ID=
GOOGLE_CLIENT_SECRET=
RAZORPAY_KEY_ID=
RAZORPAY_KEY_SECRET=
RAZORPAY_WEBHOOK_SECRET=
R2_ENDPOINT=
R2_BUCKET=
R2_ACCESS_KEY_ID=
R2_SECRET_ACCESS_KEY=
R2_PUBLIC_BASE_URL=
IMAGE_SEGMENT_PROVIDER=
IMAGE_MODEL_API_KEY=
IMAGE_MODEL_ENDPOINT=
IMAGE_GEN_CLOUDFLARE_ACCOUNT_ID=
IMAGE_GEN_CLOUDFLARE_API_TOKEN=
IMAGE_GEN_GEMINI_API_KEY=
IMAGE_GEN_MODELS_SCENE=
IMAGE_GEN_MODELS_LISTING=
RESEND_API_KEY=
EMAIL_FROM=
ENCRYPTION_KEY=
CREDENTIAL_KEYS=
SHIPROCKET_WEBHOOK_TOKEN=
CHANNELS_CONNECT=
FLIPKART_APP_ID=
FLIPKART_APP_SECRET=
AMAZON_APP_ID=
AMAZON_APP_SECRET=
AMAZON_SOLUTION_ID=
RATE_LIMIT_STORE_URL=
RATE_LIMIT_STORE_TOKEN=
# Cloudflare is the only way in (cloudflared), so its header is the real client address.
RATE_LIMIT_CLIENT_IP_HEADER=cf-connecting-ip
ORG_HANDLE_HOLD_DAYS=
BLOCK_CRAWLERS=$BLOCK
GOOGLE_VERIFICATION_TOKEN=
ENV
  chown "$DEPLOY_USER:$DEPLOY_USER" "$WEB_DIR/.env"
  chmod 0600 "$WEB_DIR/.env"
  echo "Wrote $WEB_DIR/.env with empty values: fill it in before the first deploy."
else
  echo "$WEB_DIR/.env already exists; left as it is."
fi
