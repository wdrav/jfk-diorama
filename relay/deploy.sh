#!/bin/bash
# Install or update the relay on a Linux server over SSH: relay/deploy.sh [host] (default: the Hetzner server).
# Copies only what the relay needs, the systemd unit, and (first time) the secret from ~/.config/jfk-diorama/relay.env.
set -euo pipefail
cd "$(dirname "$0")/.."
H=${1:-root@89.167.85.50}; SSH="ssh -i $HOME/.ssh/jfk_relay"
$SSH "$H" 'id relay >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin relay; mkdir -p /opt/jfk-relay/scripts /opt/jfk-relay/demo/data /opt/jfk-relay/cache && chown relay /opt/jfk-relay/cache'
COPYFILE_DISABLE=1 tar --no-xattrs -cf - scripts/serve.py scripts/fetch_data.py demo/data/jfk_airport.json relay/jfk-relay.service | $SSH "$H" 'tar xf - -C /opt/jfk-relay && mv /opt/jfk-relay/relay/jfk-relay.service /etc/systemd/system/ && rmdir /opt/jfk-relay/relay'
if ! $SSH "$H" test -f /etc/jfk-relay.env; then # the secret: piped, never echoed; the server posts to the apex domain
  sed 's#^RELAY_URL=.*#RELAY_URL=https://jfkdiorama.com/api/ingest#' "$HOME/.config/jfk-diorama/relay.env" | $SSH "$H" 'umask 077; cat > /etc/jfk-relay.env; chown root:relay /etc/jfk-relay.env; chmod 640 /etc/jfk-relay.env'
fi
$SSH "$H" 'systemctl daemon-reload && systemctl enable --now jfk-relay >/dev/null 2>&1 && systemctl restart jfk-relay && sleep 3 && systemctl is-active jfk-relay'
