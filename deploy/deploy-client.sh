#!/usr/bin/env bash
# =============================================================================
# Build React app and deploy to EC2 /var/www/ekkamone  (all-in-one deployment).
# For S3+CloudFront, see the S3 section at the bottom.
# Usage: bash deploy/deploy-client.sh
# =============================================================================
set -euo pipefail

# ── Config — edit these ───────────────────────────────────────────────────────
EC2_HOST="${EC2_HOST:-ec2-user@your-ec2-ip}"
EC2_KEY="${EC2_KEY:-~/.ssh/ekkamone.pem}"
# For S3+CloudFront deployment, set these:
# S3_BUCKET="s3://your-bucket-name"
# CF_DIST_ID="EXXXXXXXXXXXXXX"
# ─────────────────────────────────────────────────────────────────────────────

echo "Building React app..."
cd portal-client

# Copy production env if it exists
[ -f .env.production ] && echo "Using .env.production" || echo "No .env.production found — using defaults"

npm run build
echo "Build complete: dist/ ready"

# ── Option A: EC2 all-in-one ──────────────────────────────────────────────────
echo "Uploading to EC2..."
tar -czf /tmp/ekkamone-client.tar.gz -C dist .
scp -i "$EC2_KEY" /tmp/ekkamone-client.tar.gz "$EC2_HOST:/tmp/"
ssh -i "$EC2_KEY" "$EC2_HOST" bash <<'REMOTE'
  set -e
  rm -rf /var/www/ekkamone/*
  tar -xzf /tmp/ekkamone-client.tar.gz -C /var/www/ekkamone
  rm /tmp/ekkamone-client.tar.gz
  echo "Client deployed to /var/www/ekkamone"
REMOTE
rm /tmp/ekkamone-client.tar.gz
cd ..

# ── Option B: S3 + CloudFront ─────────────────────────────────────────────────
# Uncomment below (and comment out Option A above) for S3+CloudFront deployment:
#
# echo "Syncing to S3..."
# aws s3 sync dist/ "$S3_BUCKET" \
#   --delete \
#   --cache-control "public, max-age=31536000, immutable" \
#   --exclude "index.html"
#
# aws s3 cp dist/index.html "$S3_BUCKET/index.html" \
#   --cache-control "no-cache"
#
# echo "Invalidating CloudFront cache..."
# aws cloudfront create-invalidation \
#   --distribution-id "$CF_DIST_ID" \
#   --paths "/*"
# ─────────────────────────────────────────────────────────────────────────────

echo "Done."
