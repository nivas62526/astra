[CmdletBinding()]
param(
    [switch]$Watch,
    [switch]$ValidateOnly
)

$ErrorActionPreference = 'Stop'

$backendRoot = Split-Path -Parent $PSScriptRoot
$dotenvPath = Join-Path $backendRoot '.env'

if (-not (Test-Path -LiteralPath $dotenvPath)) {
    throw "Missing $dotenvPath. Copy .env.example to .env and configure the local runtime first."
}

# Docker foundation PostgreSQL is deliberately published on host port 5433.
# Read the local-only value without writing or displaying it, then override it
# for this child process so Nest checks the same database that Docker exposes.
$databaseLine = Get-Content -LiteralPath $dotenvPath |
    Where-Object { $_ -match '^\s*DATABASE_URL\s*=' } |
    Select-Object -First 1

if (-not $databaseLine) {
    throw 'DATABASE_URL is required in backend/.env.'
}

$databaseUrl = ($databaseLine -replace '^\s*DATABASE_URL\s*=\s*', '').Trim().Trim('"').Trim("'")
$foundationUrl = $databaseUrl `
    -replace 'localhost:5432', 'localhost:5433' `
    -replace '127\.0\.0\.1:5432', '127.0.0.1:5433'

if ($foundationUrl -eq $databaseUrl) {
    throw 'DATABASE_URL must point to localhost or 127.0.0.1 on port 5432 before using the Docker foundation launcher.'
}

$env:DATABASE_URL = $foundationUrl

if ($ValidateOnly) {
    Write-Host 'Docker foundation database endpoint validation passed.' -ForegroundColor Green
    exit 0
}

$npmArguments = if ($Watch) { @('run', 'start:dev') } else { @('run', 'start') }

Write-Host 'Starting ASTRA against the Docker foundation database on port 5433.' -ForegroundColor Cyan
& npm.cmd @npmArguments
exit $LASTEXITCODE
