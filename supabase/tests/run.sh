#!/bin/sh
# Test bazy na lokalnym Postgresie 15+. Użycie: supabase/tests/run.sh (zmienne PGHOST/PGUSER jak w psql)
set -e; cd "$(dirname "$0")/.."
dropdb --if-exists budowa_test; createdb budowa_test
q="psql -qX -v ON_ERROR_STOP=1 -d budowa_test -o /dev/null"
$q -c "drop role if exists anon" -c "drop role if exists authenticated"
$q -f tests/stub.sql; $q -f migrations/0001_schema.sql; $q -f migrations/0003_wersja2.sql; $q -f migrations/0004_grupy_zdjec.sql; $q -f tests/access.sql
dropdb budowa_test
