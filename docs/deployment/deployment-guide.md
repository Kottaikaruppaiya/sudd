# ORVEXA Architect — Security & Deployment Guide

## 1. Security Architecture
- Passwords hashed with Node `crypto.scryptSync` + per-user random salt and verified with `crypto.timingSafeEqual`.
- Session tokens stored in `HttpOnly`, `SameSite=Lax` signed cookies (`HMAC-SHA256`).
- Role-Based Access Control enforced server-side on every endpoint (`SUPER_ADMIN` vs `ADMIN` project assignment checks).
- Private storage (`./storage/private`) is never served statically; downloads stream exclusively through `/api/v1/exports/files/:fileId/download` after ownership and SHA-256 integrity checks.
- `GEMINI_API_KEY` is read solely on the server (`process.env.GEMINI_API_KEY`).

## 2. VPS Production Deployment (`docker-compose.yml`)
1. Copy `.env.example` to `.env` and set strong `POSTGRES_PASSWORD`, `SESSION_SECRET`, and `GEMINI_API_KEY`.
2. Start isolated containers: `docker compose up -d --build`.
3. Verify health: `curl http://localhost/api/v1/health`.
4. Backups & restore: `./infrastructure/docker/backup.sh` and `./infrastructure/docker/restore.sh`.
