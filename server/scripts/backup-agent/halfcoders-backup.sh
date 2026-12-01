#!/usr/bin/env bash
# Half Coders' backup agent: runs on the office PC every 2 minutes, by a
# systemd user timer (install.sh sets it up). Each run:
#
#  1. checks in with the API. That reads no database, so it never wakes Neon.
#     The admin's "Database & backups" page then shows the PC as online, and
#     the PC learns whether someone pressed "Back up now";
#  2. backs up when asked to, or when the newest backup here is EVERY_HOURS
#     old: pg_dump of the whole production database into BACKUP_DIR, read back
#     once to prove it's whole;
#  3. keeps the newest KEEP backups and deletes the older ones;
#  4. reports the result to the API, for the admin page.
#
# Needs PostgreSQL 18's client (sudo apt install postgresql-client-18), curl
# and python3. Reads DATABASE_URL, BACKEND_URL and BACKUP_AGENT_TOKEN from
# ENV_FILE (server/.env.production); BACKUP_DIR comes from the environment.
#
#   halfcoders-backup.sh          what the timer runs
#   halfcoders-backup.sh --now    back up straight away
#
# Restoring: server/README.md, "Backups".
set -euo pipefail

BACKUP_DIR="${BACKUP_DIR:?Set BACKUP_DIR to the folder that keeps the backups}"
ENV_FILE="${ENV_FILE:?Set ENV_FILE to server/.env.production}"
KEEP="${KEEP:-30}"
EVERY_HOURS="${EVERY_HOURS:-24}"
# After a failed daily backup, wait this long before trying again — each
# report wakes the database, so a failing PC mustn't report every 2 minutes.
RETRY_HOURS="${RETRY_HOURS:-6}"

log() { echo "[halfcoders-backup] $*"; }

# One value from the env file, without sourcing it (values may hold anything).
env_value() { grep -E "^$1=" "$ENV_FILE" | tail -1 | cut -d= -f2- | sed -E "s/^['\"]//; s/['\"][[:space:]]*$//" || true; }

if [ ! -d "$BACKUP_DIR" ]; then
    log "Backup folder not found (is the drive mounted?): $BACKUP_DIR"
    exit 0
fi
if [ ! -r "$ENV_FILE" ]; then
    log "Can't read $ENV_FILE"
    exit 1
fi

# One run at a time: a long dump outlasts the 2-minute timer.
exec 9>"$BACKUP_DIR/.agent.lock"
flock -n 9 || exit 0

DATABASE_URL=$(env_value DATABASE_URL)
API=$(env_value BACKEND_URL)
API="${API%/}"
TOKEN=$(env_value BACKUP_AGENT_TOKEN)
HOST=$(hostname)

# PostgreSQL 18's own tools first: the database is 18, and pg_dump must be the same or newer.
PG_DUMP=""
PG_RESTORE=""
PG_VERSION="missing"
for bin in /usr/lib/postgresql/18/bin "$(dirname "$(command -v pg_dump 2>/dev/null || echo /nonexistent/x)")"; do
    if [ -x "$bin/pg_dump" ] && [ -x "$bin/pg_restore" ]; then
        version=$("$bin/pg_dump" --version | awk '{ print $3; exit }')
        if [ "${version%%.*}" -ge 18 ] 2>/dev/null; then
            PG_DUMP="$bin/pg_dump"
            PG_RESTORE="$bin/pg_restore"
            PG_VERSION="$version"
            break
        fi
        PG_VERSION="$version (too old, needs 18)"
    fi
done

# 1. Check in.
REQUESTED=false
if [ -n "$API" ] && [ -n "$TOKEN" ]; then
    answer=$(curl -fsS --max-time 20 -G -H "Authorization: Bearer $TOKEN" \
        --data-urlencode "host=$HOST" --data-urlencode "folder=$BACKUP_DIR" --data-urlencode "pgDump=$PG_VERSION" \
        "$API/api/v1/system/backup-agent" 2>/dev/null) || answer=""
    if [ -n "$answer" ]; then
        REQUESTED=$(python3 -c 'import json, sys; print(str(json.load(sys.stdin)["data"]["requested"]).lower())' <<< "$answer" 2>/dev/null || echo false)
    else
        log "Couldn't check in with $API (offline, or the server isn't updated yet). The daily backup still runs."
    fi
else
    log "BACKEND_URL or BACKUP_AGENT_TOKEN missing in $ENV_FILE: not checking in."
fi

# 2. Is one due?
age_of() { echo $(( $(date +%s) - $(stat -c %Y "$1") )); }
mapfile -t BACKUPS < <(ls -1t "$BACKUP_DIR"/halfcoders-*.dump 2>/dev/null || true)
FAILED_MARK="$BACKUP_DIR/.last-failure"
TRIGGER=""
if [ "${1:-}" = "--now" ]; then
    TRIGGER=manual
elif [ "$REQUESTED" = "true" ]; then
    TRIGGER=requested
elif [ "${#BACKUPS[@]}" -eq 0 ] || [ "$(age_of "${BACKUPS[0]}")" -ge $(( EVERY_HOURS * 3600 )) ]; then
    if [ ! -e "$FAILED_MARK" ] || [ "$(age_of "$FAILED_MARK")" -ge $(( RETRY_HOURS * 3600 )) ]; then
        TRIGGER=daily
    fi
fi
[ -n "$TRIGGER" ] || exit 0

# Without pg_dump there's nothing to report: the check-in already told the
# admin page it's missing, and a report would wake the database for nothing.
# Checked every run, so the first backup follows the install; said every 6 hours.
MISSING_MARK="$BACKUP_DIR/.pg-dump-missing"
if [ -z "$PG_DUMP" ]; then
    if [ ! -e "$MISSING_MARK" ] || [ "$(age_of "$MISSING_MARK")" -ge $(( 6 * 3600 )) ]; then
        log "PostgreSQL 18's pg_dump isn't installed ($PG_VERSION). Install it: sudo apt install postgresql-client-18"
        touch "$MISSING_MARK"
    fi
    exit 0
fi
rm -f -- "$MISSING_MARK"

STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
FILE_NAME=""
SIZE=""
TABLES=""
SHA=""

# 4. Tell the API how it went (quietly skipped when it can't be reached).
report() {
    [ -n "$API" ] && [ -n "$TOKEN" ] || return 0
    R_OK="$1" R_ERROR="${2:-}" R_FILE="$FILE_NAME" R_SIZE="$SIZE" R_TABLES="$TABLES" R_SHA="$SHA" \
    R_STARTED="$STARTED" R_TRIGGER="$TRIGGER" R_FOLDER="$BACKUP_DIR" R_HOST="$HOST" python3 - <<'PY' |
import datetime
import json
import os

e = os.environ
number = lambda key: int(e[key]) if e.get(key) else None
print(json.dumps({
    "ok": e["R_OK"] == "true",
    "error": (e.get("R_ERROR") or "")[:1000] or None,
    "file": e.get("R_FILE") or None,
    "sizeBytes": number("R_SIZE"),
    "tables": number("R_TABLES"),
    "sha256": e.get("R_SHA") or None,
    "startedAt": e["R_STARTED"],
    "finishedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
    "trigger": e["R_TRIGGER"],
    "folder": e["R_FOLDER"],
    "host": e["R_HOST"],
}))
PY
    curl -fsS --max-time 30 -X POST -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \
        --data-binary @- "$API/api/v1/system/backup-agent/report" > /dev/null \
        || log "Couldn't report the result to the API."
}

TMP=""
fail() {
    [ -n "$TMP" ] && rm -f -- "$TMP"
    log "Backup failed: $1"
    touch "$FAILED_MARK"
    report false "$1"
    exit 1
}

[ -n "$DATABASE_URL" ] || fail "DATABASE_URL is missing in $ENV_FILE"

# pg_dump needs a direct connection (Neon's pooler can't serve it) and plain
# libpq parameters (Prisma's ?schema= isn't one).
DUMP_URL=$(DATABASE_URL="$DATABASE_URL" python3 - <<'PY'
import os
import urllib.parse as up

url = up.urlsplit(os.environ["DATABASE_URL"])
keep = {"channel_binding", "options", "application_name", "connect_timeout"}
query = [(k, v) for k, v in up.parse_qsl(url.query) if k in keep]
query.append(("sslmode", "require"))
print(up.urlunsplit((url.scheme, url.netloc.replace("-pooler.", "."), url.path, up.urlencode(query), "")))
PY
)

# 3. Back up: into a hidden file first, renamed only once it's proven whole.
FILE_NAME="halfcoders-$(date +%Y-%m-%d_%H%M).dump"
TMP="$BACKUP_DIR/.$FILE_NAME.partial"
log "Backing up ($TRIGGER) to $BACKUP_DIR/$FILE_NAME"
if ! ERR=$("$PG_DUMP" "$DUMP_URL" --format=custom --compress=9 --no-owner --no-privileges --file="$TMP" 2>&1); then
    fail "pg_dump: $(echo "$ERR" | tail -1)"
fi
TABLES=$("$PG_RESTORE" --list "$TMP" | grep -c " TABLE DATA " || true)
if [ "${TABLES:-0}" -lt 10 ]; then
    fail "The dump holds only ${TABLES:-0} tables. Is DATABASE_URL the production database?"
fi
chmod 600 "$TMP"
mv -- "$TMP" "$BACKUP_DIR/$FILE_NAME"
TMP=""
SIZE=$(stat -c %s "$BACKUP_DIR/$FILE_NAME")
SHA=$(sha256sum "$BACKUP_DIR/$FILE_NAME" | cut -d' ' -f1)
rm -f -- "$FAILED_MARK"
log "Done: $TABLES tables, $(du -h "$BACKUP_DIR/$FILE_NAME" | cut -f1)."

# Keep the newest KEEP.
mapfile -t BACKUPS < <(ls -1t "$BACKUP_DIR"/halfcoders-*.dump 2>/dev/null || true)
for old in "${BACKUPS[@]:KEEP}"; do
    rm -f -- "$old" && log "Removed the old backup $(basename "$old")"
done

report true
