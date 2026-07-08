#!/usr/bin/env bash
# =============================================================================
# EkkamOne Portal — EC2 Bootstrap Script
# Run once on a fresh Amazon Linux 2023 or Ubuntu 22.04 instance.
# Usage: sudo bash setup-ec2.sh
# =============================================================================
set -euo pipefail

echo "======================================================"
echo " EkkamOne EC2 Setup"
echo "======================================================"

# ── 1. System packages ────────────────────────────────────────────────────────
echo "[1/7] Installing system packages..."
if command -v apt-get &>/dev/null; then
    # Ubuntu / Debian
    apt-get update -y
    apt-get install -y git curl nginx certbot python3-certbot-nginx
elif command -v dnf &>/dev/null; then
    # Amazon Linux 2023
    dnf update -y
    dnf install -y git curl nginx
    # certbot via pip on AL2023
    pip3 install certbot certbot-nginx
else
    echo "Unsupported distro"; exit 1
fi

# ── 2. Node.js 20 LTS ─────────────────────────────────────────────────────────
echo "[2/7] Installing Node.js 20..."
curl -fsSL https://rpm.nodesource.com/setup_20.x | bash - 2>/dev/null || \
curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
if command -v apt-get &>/dev/null; then apt-get install -y nodejs; else dnf install -y nodejs; fi
node -v
npm -v

# ── 3. PM2 ───────────────────────────────────────────────────────────────────
echo "[3/7] Installing PM2..."
npm install -g pm2
pm2 startup systemd -u ec2-user --hp /home/ec2-user 2>/dev/null || \
pm2 startup systemd -u ubuntu  --hp /home/ubuntu  2>/dev/null  || true

# ── 4. Application directories ────────────────────────────────────────────────
echo "[4/7] Creating app directories..."
mkdir -p /var/www/ekkamone          # React SPA static files
mkdir -p /var/www/ekkamone-server   # Node.js API
mkdir -p /var/log/ekkamone

# ── 5. Nginx ──────────────────────────────────────────────────────────────────
echo "[5/7] Configuring Nginx..."
# Copy config
cp /tmp/ekkamone/deploy/nginx.conf /etc/nginx/sites-available/ekkamone 2>/dev/null || \
cp /tmp/nginx.conf /etc/nginx/conf.d/ekkamone.conf 2>/dev/null || true

# On Ubuntu: enable the site
if [ -d /etc/nginx/sites-enabled ]; then
    ln -sf /etc/nginx/sites-available/ekkamone /etc/nginx/sites-enabled/ekkamone
    rm -f /etc/nginx/sites-enabled/default
fi

nginx -t
systemctl enable nginx
systemctl restart nginx

# ── 6. Node.js API ────────────────────────────────────────────────────────────
echo "[6/7] Deploying Node.js server..."
if [ -d /tmp/ekkamone/portal-server ]; then
    cp -r /tmp/ekkamone/portal-server/. /var/www/ekkamone-server/
    cd /var/www/ekkamone-server
    npm ci --omit=dev
    # .env must already exist — copy from .env.production.example and edit
    if [ ! -f .env ]; then
        echo "⚠️  No .env found. Copy .env.production.example to .env and set real values!"
        cp .env.production.example .env
    fi
    pm2 start /tmp/ekkamone/deploy/pm2.config.js --env production
    pm2 save
fi

# ── 7. Firewall ───────────────────────────────────────────────────────────────
echo "[7/7] Configuring firewall..."
if command -v ufw &>/dev/null; then
    ufw allow 80/tcp
    ufw allow 443/tcp
    ufw allow 22/tcp
    ufw --force enable
fi

echo ""
echo "======================================================"
echo " Setup complete!"
echo " Next steps:"
echo "   1. Edit /var/www/ekkamone-server/.env with real DB/JWT values"
echo "   2. pm2 restart ekkamone-api"
echo "   3. Upload React build: see deploy/deploy-client.sh"
echo "   4. SSL: sudo certbot --nginx -d yourdomain.com"
echo "======================================================"
