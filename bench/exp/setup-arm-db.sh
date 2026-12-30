#!/bin/sh
# Usage: setup-arm-db.sh <checkout-root> <psql-url>
# Applies a checkout's own drizzle migrations (journal order) to an empty database, so the
# acquire ladder of that checkout has the registry it needs. Throwaway local Postgres only.
set -e
ROOT="$1"; URL="$2"
D="$ROOT/packages/db/drizzle"
P="psql -v ON_ERROR_STOP=1 -q $URL"
$P -f "$D/rls_bootstrap.sql" >/dev/null
for tag in $(grep '"tag"' "$D/meta/_journal.json" | sed 's/.*"tag": *"\([^"]*\)".*/\1/'); do
  $P -f "$D/$tag.sql" >/dev/null
done
$P -f "$D/rls_bootstrap.sql" >/dev/null
$P -c "insert into hypercrawl.tenants (id,name,slug) values ('local','local','local') on conflict do nothing" >/dev/null
echo "migrated $ROOT"
