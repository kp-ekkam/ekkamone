# EkkamOne Portal — AWS Deployment Guide

## Architecture

```
Internet
    │
    ▼
EC2 Instance (t3.small)
├── Nginx :80/:443  ──── serves /var/www/ekkamone (React SPA)
│       └── /api/*  ──── proxies to → Node.js :3001
└── PM2   :3001     ──── Node.js API

RDS MySQL 8.0 (private subnet, not internet-accessible)
```

All-in-one EC2 is recommended for an internal portal — simpler to operate, no cross-origin issues.

---

## Prerequisites

- AWS account with permissions for EC2, RDS, VPC, and Security Groups
- AWS CLI configured locally (`aws configure`)
- SSH key pair created in the target region

---

## Step 1 — Create RDS MySQL Instance

1. Go to **AWS Console → RDS → Create database**
2. Settings:
   | Field | Value |
   |---|---|
   | Engine | MySQL 8.0 |
   | Template | Free tier (dev) or Production |
   | DB instance identifier | `ekkamone-db` |
   | Master username | `ekkam` |
   | Master password | *(generate a strong password)* |
   | DB instance class | `db.t3.micro` (dev) / `db.t3.small` (prod) |
   | Storage | 20 GB gp3 |
   | Multi-AZ | No (dev) / Yes (prod) |
   | VPC | Default or your VPC |
   | Public access | **No** (keep DB private) |
   | VPC security group | Create new: `ekkamone-rds-sg` |

3. After creation, note the **Endpoint** URL — you'll need it for `.env`

4. Edit the RDS security group to allow inbound TCP 3306 **only from the EC2 security group** (not 0.0.0.0/0)

---

## Step 2 — Create EC2 Instance

1. Go to **AWS Console → EC2 → Launch Instance**
2. Settings:
   | Field | Value |
   |---|---|
   | AMI | Ubuntu 22.04 LTS (or Amazon Linux 2023) |
   | Instance type | `t3.small` |
   | Key pair | Your existing key pair |
   | Security group | Create new: `ekkamone-ec2-sg` |
   | Inbound rules | SSH (22) from your IP; HTTP (80) from 0.0.0.0/0; HTTPS (443) from 0.0.0.0/0 |
   | Storage | 20 GB gp3 |

3. Launch and note the **Public IP**

---

## Step 3 — Initialize the Database

Connect to RDS from your local machine (use EC2 as a bastion, or temporarily allow your IP in the RDS security group for setup only):

```bash
# Option A: SSH tunnel through EC2
ssh -i ~/.ssh/ekkamone.pem -L 3307:your-db.xxxx.rds.amazonaws.com:3306 ubuntu@EC2_PUBLIC_IP -N &

# Then connect locally via the tunnel
mysql -h 127.0.0.1 -P 3307 -u ekkam -p

# Or Option B: run from EC2 directly
ssh -i ~/.ssh/ekkamone.pem ubuntu@EC2_PUBLIC_IP
mysql -h your-db.xxxx.rds.amazonaws.com -u ekkam -p
```

Once connected:

```sql
CREATE DATABASE IF NOT EXISTS ekkamone CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE ekkamone;

-- Run schema (paste contents of deploy/schema.sql)
SOURCE /path/to/deploy/schema.sql;

-- Run lookups seed (paste contents of deploy/seed-lookups.sql)
SOURCE /path/to/deploy/seed-lookups.sql;

-- Create your admin user
-- Generate bcrypt hash locally first:
--   node -e "const b=require('bcryptjs'); b.hash('YourPassword123!',12).then(console.log)"
INSERT INTO users (name, email, password_hash, role) VALUES
  ('Your Name', 'you@company.com', '$2a$12$HASH_FROM_ABOVE', 'admin');
```

---

## Step 4 — Bootstrap EC2

```bash
# Copy project files to EC2
scp -i ~/.ssh/ekkamone.pem -r . ubuntu@EC2_PUBLIC_IP:/tmp/ekkamone

# SSH in
ssh -i ~/.ssh/ekkamone.pem ubuntu@EC2_PUBLIC_IP

# Run the setup script
sudo bash /tmp/ekkamone/deploy/setup-ec2.sh
```

---

## Step 5 — Configure Environment Variables

On the EC2 instance:

```bash
cp /var/www/ekkamone-server/.env.production.example /var/www/ekkamone-server/.env
nano /var/www/ekkamone-server/.env
```

Fill in:
```env
PORT=3001
NODE_ENV=production

DB_HOST=your-db.xxxxxxxxxxxx.ap-south-1.rds.amazonaws.com
DB_PORT=3306
DB_NAME=ekkamone
DB_USER=ekkam
DB_PASSWORD=YOUR_STRONG_DB_PASSWORD

# Generate: node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
JWT_SECRET=YOUR_LONG_RANDOM_SECRET
JWT_EXPIRES_IN=8h

# Use your domain or EC2 public IP
CLIENT_ORIGIN=http://EC2_PUBLIC_IP
```

Then restart:

```bash
pm2 restart ekkamone-api
pm2 logs ekkamone-api --lines 20   # verify no errors
```

---

## Step 6 — Deploy React Frontend

From your local machine:

```bash
# Set environment variables for the deploy script
export EC2_HOST="ubuntu@EC2_PUBLIC_IP"
export EC2_KEY="~/.ssh/ekkamone.pem"

bash deploy/deploy-client.sh
```

Verify it works:

```bash
curl http://EC2_PUBLIC_IP/api/health    # should return {"status":"ok"}
# Open http://EC2_PUBLIC_IP in browser — login page should appear
```

---

## Step 7 — HTTPS with Let's Encrypt (recommended)

Point a domain A record to the EC2 public IP, then:

```bash
ssh -i ~/.ssh/ekkamone.pem ubuntu@EC2_PUBLIC_IP

sudo certbot --nginx -d portal.yourdomain.com

# Update .env
nano /var/www/ekkamone-server/.env
# Set: CLIENT_ORIGIN=https://portal.yourdomain.com

pm2 restart ekkamone-api
```

Certbot auto-renews — set it up:

```bash
sudo systemctl enable certbot.timer
sudo systemctl start certbot.timer
```

---

## Ongoing Deployments

**Deploy server changes:**
```bash
export EC2_HOST="ubuntu@EC2_PUBLIC_IP"
export EC2_KEY="~/.ssh/ekkamone.pem"
bash deploy/deploy-server.sh
```

**Deploy frontend changes:**
```bash
bash deploy/deploy-client.sh
```

---

## Monitoring & Logs

```bash
# PM2 process status
pm2 status

# Live API logs
pm2 logs ekkamone-api

# Nginx logs
sudo tail -f /var/log/nginx/access.log
sudo tail -f /var/log/nginx/error.log

# App logs
tail -f /var/log/ekkamone/error.log
```

---

## Local Development with Docker

Run the full stack locally (Node.js + MySQL) — no need to install MySQL separately:

```bash
docker-compose up -d

# First time — create your admin user
docker-compose exec db mysql -u ekkam -pekkampass ekkamone

# Then in MySQL:
# (generate bcrypt hash first as above)
# INSERT INTO users ...
```

The API is at `http://localhost:3001`  
The React dev server proxies `/api` to it at `http://localhost:5173`

---

## Database Schema Changes

Migrations are idempotent Node.js scripts. Run them in order against RDS:

```bash
# From EC2 or via SSH tunnel
cd /var/www/ekkamone-server
node src/db/migrate-v2.js
node src/db/migrate-sales.js
node src/db/migrate-rbac.js
```

---

## Cost Estimate (ap-south-1 / Mumbai)

| Resource | Spec | ~Monthly Cost |
|---|---|---|
| EC2 | t3.small (2 vCPU, 2 GB) | ~$15 |
| RDS | db.t3.micro MySQL 8.0, 20 GB | ~$15 |
| Data transfer | < 1 GB/mo | ~$0 |
| Route 53 | 1 hosted zone | ~$0.50 |
| ACM + CloudFront | Free tier | $0 |
| **Total** | | **~$30/mo** |

---

## Security Checklist

- [ ] RDS not publicly accessible (VPC private subnet only)
- [ ] EC2 security group: SSH restricted to office IP only (not 0.0.0.0/0)
- [ ] Strong DB password (16+ chars, mixed)
- [ ] JWT_SECRET is a long random hex string (48+ bytes)
- [ ] HTTPS enabled with valid certificate
- [ ] `.env` not committed to git — add to `.gitignore`
- [ ] NODE_ENV=production in server .env
