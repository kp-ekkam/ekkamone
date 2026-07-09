# EkkamOne — Docker convenience commands
# Usage: make <target>

.PHONY: help build up down logs shell-server shell-db seed-admin clean

help:
	@echo ""
	@echo "  make build        Build (or rebuild) all Docker images"
	@echo "  make up           Start all containers in the background"
	@echo "  make down         Stop and remove containers"
	@echo "  make logs         Tail logs from all containers"
	@echo "  make shell-server Open a shell in the server container"
	@echo "  make shell-db     Open a MySQL shell"
	@echo "  make seed-admin   Create the first admin user (interactive)"
	@echo "  make clean        Remove containers, images, and DB volume"
	@echo ""

build:
	docker compose build --no-cache

up:
	@if [ ! -f .env.docker ]; then \
	  echo "⚠  .env.docker not found. Copying from example..."; \
	  cp .env.docker.example .env.docker; \
	  echo "   Edit .env.docker and set real secrets, then run: make up"; \
	  exit 1; \
	fi
	docker compose up -d --build
	@echo ""
	@echo "✅  EkkamOne is running at http://localhost"
	@echo "   Run 'make seed-admin' if this is a fresh install."

down:
	docker compose down

logs:
	docker compose logs -f

shell-server:
	docker compose exec server sh

shell-db:
	docker compose exec db mysql -u $${DB_USER:-ekkam} -p$${DB_PASSWORD:-ekkampass} $${DB_NAME:-ekkamone}

seed-admin:
	@echo "Creating admin user..."
	@read -p "Name: " name; \
	 read -p "Email: " email; \
	 read -s -p "Password: " pw; echo; \
	 hash=$$(docker compose exec -T server node -e \
	   "const b=require('bcryptjs'); b.hash('$$pw',12).then(h=>process.stdout.write(h))"); \
	 docker compose exec -T db mysql \
	   -u $${DB_USER:-ekkam} -p$${DB_PASSWORD:-ekkampass} $${DB_NAME:-ekkamone} \
	   -e "INSERT INTO users (name,email,password_hash,role) VALUES ('$$name','$$email','$$hash','admin') ON DUPLICATE KEY UPDATE role='admin';"; \
	 echo "Admin user created: $$email"

clean:
	docker compose down --rmi all --volumes --remove-orphans
