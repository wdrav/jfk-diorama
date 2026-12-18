#!/bin/bash
# Start the relay with the private settings in ~/.config/jfk-diorama/relay.env (RELAY_URL, RELAY_KEY).
# Used by the macOS LaunchAgent (relay/com.jfk-diorama.relay.plist); also fine to run by hand.
set -a; . "$HOME/.config/jfk-diorama/relay.env"; set +a
cd "$(dirname "$0")/.."
exec "${PYTHON:-python3}" scripts/serve.py
