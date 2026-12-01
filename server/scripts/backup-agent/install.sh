#!/usr/bin/env bash
# Sets up the backup agent (halfcoders-backup.sh) on this PC as a systemd
# *user* timer: every 2 minutes while you're logged in, starting a minute
# after login. No root needed (but pg_dump is: sudo apt install postgresql-client-18).
#
#   server/scripts/backup-agent/install.sh "/path/to/backup folder"
#   server/scripts/backup-agent/install.sh --uninstall
#
# Logs: journalctl --user -u halfcoders-backup -n 50
set -euo pipefail

HERE="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
UNIT_DIR="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"

if [ "${1:-}" = "--uninstall" ]; then
    systemctl --user disable --now halfcoders-backup.timer 2>/dev/null || true
    rm -f "$UNIT_DIR/halfcoders-backup.service" "$UNIT_DIR/halfcoders-backup.timer"
    systemctl --user daemon-reload
    echo "Backup agent removed. The backups themselves are left where they are."
    exit 0
fi

BACKUP_DIR="${1:?Usage: install.sh \"/path/to/backup folder\"}"
BACKUP_DIR="$(cd "$BACKUP_DIR" && pwd)"
ENV_FILE="${ENV_FILE:-$(cd "$HERE/../.." && pwd)/.env.production}"
[ -r "$ENV_FILE" ] || { echo "Can't read $ENV_FILE (set ENV_FILE=... to use another)"; exit 1; }
chmod +x "$HERE/halfcoders-backup.sh"

# systemd's own quoting, so paths with spaces ("Half Coders") survive.
quote() { printf '"%s"' "$(printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g')"; }

mkdir -p "$UNIT_DIR"
cat > "$UNIT_DIR/halfcoders-backup.service" <<EOF
[Unit]
Description=Half Coders database backup agent

[Service]
Type=oneshot
Environment=$(quote "BACKUP_DIR=$BACKUP_DIR")
Environment=$(quote "ENV_FILE=$ENV_FILE")
ExecStart=/usr/bin/env bash $(quote "$HERE/halfcoders-backup.sh")
Nice=10
EOF

cat > "$UNIT_DIR/halfcoders-backup.timer" <<EOF
[Unit]
Description=Half Coders backup agent: check in, and back up when due

[Timer]
OnStartupSec=1min
OnUnitActiveSec=2min
AccuracySec=15s

[Install]
WantedBy=timers.target
EOF

systemctl --user daemon-reload
systemctl --user enable --now halfcoders-backup.timer
echo "Backup agent installed: backups go to $BACKUP_DIR"
echo "Logs: journalctl --user -u halfcoders-backup -n 50"
