#!/bin/sh
# Container entrypoint: makes the data folder (bind mount ./data -> /data) writable by the
# unprivileged "node" user, then starts the command as that user.
# When Docker creates ./data on the host it is owned by root, and the app could not write to it.
set -e

APP_USER=node
DATA_DIR="${DATA_DIR:-/data}"

if [ "$(id -u)" = "0" ]; then
  mkdir -p "$DATA_DIR"
  # Fix only what is not already owned by the app user: fast on every restart.
  # -h changes symlinks themselves, never their targets.
  find "$DATA_DIR" \( ! -user "$APP_USER" -o ! -group "$APP_USER" \) -exec chown -h "$APP_USER:$APP_USER" {} +
  # Drop root. The bounding set (cap_add) is kept, so nmap's file capabilities still work.
  exec setpriv --reuid="$APP_USER" --regid="$APP_USER" --init-groups -- "$@"
fi

# Already started as a non-root user (e.g. "user:" in compose): run as is.
exec "$@"
