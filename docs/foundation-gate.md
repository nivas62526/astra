# ASTRA Foundation Gate

The Foundation Layer establishes the boundaries the intelligence layers depend
on. It does not perform extraction, chunking, embeddings, retrieval, model
calls, voice processing, market analysis, or desktop actions.

## Implemented foundation

- Centralized and startup-validated configuration for the application,
  PostgreSQL, Redis, MongoDB, Qdrant, security, storage, and reserved AI
  settings.
- Correlated request context (`requestId`, `traceId`, timestamp, route, actor)
  propagated to structured JSON logs and audit records.
- A uniform API contract for successful and failed requests.
- Audit persistence for conversations, messages, knowledge-source records, and
  knowledge-document records.
- Identity, role, permission, user-role, and role-permission schema; guards and
  permission decorators provide the authorization boundary for future protected
  operations.
- MongoDB document-store collections and indexes, Redis runtime safeguards,
  Qdrant collection naming/lifecycle safeguards, and local file storage.
- In-process domain event publishing; a Redis-backed job queue with retries and
  dead-letter handling that activates only when Redis is reachable; scheduled
  maintenance dispatch.
- Liveness, readiness, dependency status, request metrics, rate limiting, CORS,
  security headers, request-size limits, DTO validation, and Swagger identity
  documentation.

## Local dependency stack

Start the reproducible local stack from the repository root:

```powershell
docker compose -f docker-compose.foundation.yml up -d
```

The compose file deliberately uses named volumes, including for Qdrant. This
avoids the Windows bind-mount risk noted in Qdrant's local-installation guide.
It starts PostgreSQL with PostGIS, Redis, MongoDB, and Qdrant on the local ports
used by `backend/.env.example`. Apply the checked migrations once the services
are healthy:

```powershell
Set-Location backend
npx prisma migrate deploy
npm run start:dev
```

The health endpoints are:

- `GET /api/v1/health/live` — process liveness.
- `GET /api/v1/health/ready` — PostgreSQL, MongoDB, Redis, and Qdrant status.
- `GET /api/v1/system/metrics` — in-process HTTP metrics snapshot.

## Gate criteria

Do not start the Knowledge/RAG layer until all dependency services are `up` at
`/api/v1/health/ready`, migrations are current, and the test commands below
pass.

```powershell
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

## Validation record

The Foundation Gate passed on 2026-10-04 in the local ASTRA environment:

- `GET /api/v1/health/live` returned `alive` while preserving the supplied
  request and trace identifiers.
- `GET /api/v1/health/ready` returned `ready` with PostgreSQL, MongoDB, Redis,
  and Qdrant all `up`.
- Prisma reported all five migrations current; the build, unit tests, and API
  contract tests passed before live validation.

The foundation is now operationally ready. Future environments must still run
the same checks before enabling the Knowledge/RAG layer.
