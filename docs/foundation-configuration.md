# ASTRA configuration foundation

Runtime configuration is loaded once by `ConfigModule` and is accessed through
`ConfigService`. Feature and infrastructure modules must not read `process.env`
directly.

The configuration namespaces are:

- `app`: application identity, HTTP port, and API versioning.
- `database`: PostgreSQL connection configuration.
- `redis`, `mongodb`, and `qdrant`: infrastructure endpoints.
- `ai`, `security`, and `storage`: stable contracts reserved for later layers.

Startup validates the environment before connecting to any dependency. It
requires a PostgreSQL `DATABASE_URL`, enforces valid port ranges, and validates
the supported protocol for Redis, MongoDB, and Qdrant URLs. Copy
`backend/.env.example` to `backend/.env` and replace placeholder credentials
for a new environment.

For the reproducible local PostgreSQL/PostGIS, Redis, MongoDB, and Qdrant
stack, see [the Foundation Gate](foundation-gate.md).
