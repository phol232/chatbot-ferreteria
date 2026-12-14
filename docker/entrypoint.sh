set -eu

node scripts/migrate.js up

if ! node scripts/sync-knowledge.js; then
  echo "Aviso: no se sincronizó la base de conocimiento; se usará la búsqueda de texto de MySQL." >&2
fi

exec node src/main/server.js
