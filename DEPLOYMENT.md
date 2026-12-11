# SEO Auditor V4 — Production Deployment & Operations Guide

## Architecture Summary
- **Frontend (`apps/web`)**: Next.js 15 App Router (Vercel, AWS ECS, Fly.io, or Docker).
- **API (`apps/api`)**: Persistent Fastify 5 service (`:4000`) serving REST, SSE (`/api/audits/:id/progress`), OpenAPI (`/docs`), and PDF report streaming.
- **Worker (`apps/worker`)**: Persistent BullMQ + Playwright Chromium workers (`infra/Dockerfile.worker`) requiring container hosting (AWS ECS Fargate, Google Cloud Run Jobs/Always-on, Fly.io Machines, Railway, or Render).
- **Database**: Hosted PostgreSQL 16 (`DATABASE_URL`).
- **Queue / PubSub**: Hosted Redis 7 (`REDIS_URL`).
- **Object Storage**: S3-compatible storage (`S3_ENDPOINT`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`).

## 1. Local Development (Docker Compose)
1. Copy `.env.example` to `.env` and fill in `AUTH_SECRET` and `INTEGRATION_ENCRYPTION_KEY`.
2. Start all services:
   ```bash
   docker compose up --build
   ```
3. Open `http://localhost:3000` (API docs at `http://localhost:4000/docs`).

## 2. Production Deployment Steps
1. **Provision Managed Infrastructure**:
   - PostgreSQL 16 (RDS / Neon / Supabase / Cloud SQL) with SSL enabled (`?sslmode=require`).
   - Redis 7 (ElastiCache / Upstash / Memorystore) with TLS.
   - S3 / Cloudflare R2 bucket (`seo-auditor-artifacts`) with private ACLs and lifecycle retention rules (e.g. 90 days for raw snapshots, 365 days for PDF reports).
2. **Run Database Migrations**:
   ```bash
   DATABASE_URL=postgres://... pnpm --filter @seo-auditor/database db:migrate
   ```
3. **Deploy Persistent Backend (`infra/Dockerfile.api` & `infra/Dockerfile.worker`)**:
   - Deploy behind an HTTPS load balancer / reverse proxy (e.g., AWS ALB, Cloudflare, Caddy, or Nginx) pointing `api.yourdomain.com` -> `:4000`.
   - Ensure SSE proxy buffering is disabled (`proxy_buffering off;` in Nginx; `X-Accel-Buffering: no` is already emitted by Fastify).
   - Deploy `worker` containers with minimum 2 GB RAM per Chromium concurrency slot and `HEALTHCHECK` on `:4001/health`.
   - Restrict outbound worker egress via VPC security groups / egress firewall if desired, layered on top of application-level SSRF protection.
4. **Deploy Frontend (`apps/web`)**:
   - Set `NEXT_PUBLIC_API_BASE_URL=https://api.yourdomain.com`.
   - Point `app.yourdomain.com` (CNAME/ALIAS) with TLS 1.3 SSL certificates.
5. **Domain, DNS & SSL/TLS**:
   - Configure `A`/`ALIAS` or `CNAME` records for `app.<domain>` and `api.<domain>`.
   - Enforce HTTPS redirect (`301`) and HSTS (`Strict-Transport-Security: max-age=31536000; includeSubDomains`).
   - Set `NODE_ENV=production`, `APP_BASE_URL=https://app.<domain>`, `FRONTEND_URL=https://app.<domain>`, `API_BASE_URL=https://api.<domain>`, `CORS_ORIGINS=https://app.<domain>`.
6. **Backups & Monitoring**:
   - Enable daily automated PostgreSQL point-in-time recovery (PITR) snapshots.
   - Monitor `/api/health` and worker `:4001/health` with uptime alerts and Dead-Letter Queue depth metrics.
