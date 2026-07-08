#!/usr/bin/env bash
# =============================================================================
# Deploy updated Node.js server to EC2.
# Run from your local machine.
# Usage: bash deploy/deploy-server.sh
# =============================================================================
set -euo pipefail

# ── Config — edit these ───────────────────────────────────────────────────────
EC2_HOST="${EC2_HOST:-ec2-user@your-ec2-ip}"   # e.g. ec2-user@13.235.xx.xx
EC2_KEY="${EC2_KEY:-~/.ssh/ekkamone.pem}"
REMOTE_DIR="/var/www/ekkamone-server"
# ─────────────────────────────────────────────────────────────────────────────

echo "Deploying portal-server to $EC2_HOST..."

# Pack and ship (exclude node_modules and .env)
tar --exclude='./node_modules' --exclude='./.env' -czf /tmp/ekkamone-server.tar.gz -C portal-server .

scp -i "$EC2_KEY" /tmp/ekkamone-server.tar.gz "$EC2_HOST:/tmp/"

ssh -i "$EC2_KEY" "$EC2_HOST" bash <<'REMOTE'
  set -e
  cd /var/www/ekkamone-server
  tar -xzf /tmp/ekkamone-server.tar.gz
  npm ci --omit=dev
  pm2 restart ekkamone-api --update-env
  pm2 save
  rm /tmp/ekkamone-server.tar.gz
  echo "Server deployed and restarted."
REMOTE

rm /tmp/ekkamone-server.tar.gz
echo "Done."
