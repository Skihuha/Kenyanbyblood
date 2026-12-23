#!/usr/bin/env bash
# Builds a throwaway database from the migrations and runs every SQL check on it.
# Needs TEST_DATABASE_URL pointing at a Postgres 17 server (superuser), for example postgres://postgres:dev@localhost:5433/postgres
set -euo pipefail
cd "$(dirname "$0")/.."
URL="${TEST_DATABASE_URL:-postgres://postgres:dev@localhost:5433/postgres}"
DB="kbbf_sql_$$"; TARGET="${URL%/*}/$DB"
psql "$URL" -qc "create database $DB"
trap 'psql "$URL" -qc "drop database if exists $DB with (force)"' EXIT
psql "$TARGET" -qtAc "show server_version" | sed 's/^/PostgreSQL /'
# Supabase keeps extensions in their own schema, out of reach of our roles
psql "$TARGET" -qc "create schema extensions" -c "create extension pgcrypto schema extensions"
for f in migrations/*.sql; do psql "$TARGET" -v ON_ERROR_STOP=1 -q1 -f "$f" >/dev/null; done
cat tests/core.test.sql tests/access.test.sql tests/mobilisation.test.sql > /tmp/$DB.sql; psql "$TARGET" -v ON_ERROR_STOP=1 -q -f /tmp/$DB.sql 2>&1 >/dev/null | sed -E "s/^psql:[^ ]+ NOTICE: +//"; rm -f /tmp/$DB.sql
