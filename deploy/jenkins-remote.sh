#!/usr/bin/env bash
set -euo pipefail

fail() {
  echo "$*" >&2
  exit 1
}

action=${1:-}
[[ $# == 1 && ( $action == deploy || $action == rollback ) ]] || fail "Usage: $0 deploy|rollback"
: "${TARGET_HOST:?}" "${TARGET_PORT:?}" "${TARGET_DIR:?}" "${SSH_USER:?}" "${SSH_KEY_FILE:?}"
keep=${KEEP_RELEASES:-5}

# SSH passes the remote command through a login shell. Accept only simple path components.
[[ $TARGET_HOST =~ ^[a-zA-Z0-9][a-zA-Z0-9.-]*$ ]] || fail 'Invalid TARGET_HOST'
[[ $TARGET_PORT =~ ^[1-9][0-9]{0,4}$ && $TARGET_PORT -le 65535 ]] || fail 'Invalid TARGET_PORT'
[[ $TARGET_DIR =~ ^(/[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)+/?$ ]] || fail 'Invalid TARGET_DIR'
TARGET_DIR=${TARGET_DIR%/}
[[ $SSH_USER =~ ^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$ ]] || fail 'Invalid SSH_USER'
[[ -f $SSH_KEY_FILE && -r $SSH_KEY_FILE ]] || fail 'Cannot read SSH_KEY_FILE'
[[ $keep =~ ^[1-9][0-9]{0,8}$ ]] || fail 'KEEP_RELEASES must be a positive integer'

destination="$SSH_USER@$TARGET_HOST"
options=(-i "$SSH_KEY_FILE" -o BatchMode=yes -o IdentitiesOnly=yes)
if [[ -n ${KNOWN_HOSTS_FILE:-} ]]; then
  [[ -f $KNOWN_HOSTS_FILE && -r $KNOWN_HOSTS_FILE ]] || fail 'Cannot read KNOWN_HOSTS_FILE'
  options+=(-o "UserKnownHostsFile=$KNOWN_HOSTS_FILE" -o StrictHostKeyChecking=yes)
else
  options+=(-o StrictHostKeyChecking=accept-new)
fi

remote() {
  ssh -p "$TARGET_PORT" "${options[@]}" "$destination" "$@"
}

cleanup_upload() {
  remote "rm -rf -- '$upload'"
}

upload=''
archive=''
if [[ $action == deploy ]]; then
  : "${ARCHIVE_PATH:?}"
  archive=${ARCHIVE_PATH##*/}
  [[ $archive =~ ^[a-zA-Z0-9][a-zA-Z0-9_.-]*\.tar\.gz$ ]] || fail 'Invalid archive filename'
  [[ -s $ARCHIVE_PATH && -s $ARCHIVE_PATH.sha256 ]] || fail 'Missing archive or checksum'

  upload=$(remote "mkdir -p '$TARGET_DIR/incoming' && mktemp -d '$TARGET_DIR/incoming/upload.XXXXXXXXXX'")
  [[ $upload == "$TARGET_DIR/incoming/${upload##*/}" && ${upload##*/} =~ ^upload\.[a-zA-Z0-9]{10}$ ]] || fail 'Invalid upload directory'
  trap cleanup_upload EXIT
  scp -P "$TARGET_PORT" "${options[@]}" -- "$ARCHIVE_PATH" "$ARCHIVE_PATH.sha256" "$destination:$upload/"
fi

remote "bash -s -- '$action' '$TARGET_DIR' '$keep' '$upload' '$archive'" <<'REMOTE'
set -euo pipefail
umask 022
action=$1
cd -- "$2"
keep=$3
upload=$4
archive=$5

# Serialize release selection, switching and pruning across jobs sharing this site.
exec 9>.deploy.lock
flock -x 9
active=''
if [[ -L current ]]; then
  active=$(readlink current)
  if [[ ! $active =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]; then
    echo 'Unexpected current link' >&2
    exit 1
  fi
elif [[ -e current ]]; then
  echo 'current must be a symbolic link' >&2
  exit 1
fi

mkdir -p releases
work=$(mktemp -d .publish.XXXXXXXXXX)
trap 'rm -rf -- "$work"' EXIT
is_app() {
  [[ -d $1 && ! -L $1 && -s $1/server.js && -f $1/server.js && ! -L $1/server.js &&
     -s $1/.next/BUILD_ID && -d $1/.next/static && -s $1/node_modules/next/package.json &&
     -s $1/public/brand/topmax-logo.svg && -s $1/public/demo/jenkins.html && -s $1/RELEASE.txt ]]
}

switch_to() {
  ln -s -- "$1" "$work/current"
  mv -Tf -- "$work/current" current
  echo "current -> $1"
}

restart_and_check() {
  sudo -n /bin/systemctl restart web-home.service || return 1
  local deadline=$((SECONDS + 20))
  while (( SECONDS < deadline )); do
    if [[ $(curl -fs --noproxy '*' --max-time 1 -w '%{http_code}' http://127.0.0.1:3010/healthz) == ok200 ]] &&
      sudo -n /bin/systemctl is-active web-home.service; then
      return 0
    fi
    if (( SECONDS < deadline )); then sleep 1; fi
  done
  echo 'web-home failed its local health check' >&2
  return 1
}

if [[ $action == deploy ]]; then
  (
    cd "$upload"
    read -r digest _ < "$archive.sha256"
    [[ $digest =~ ^[0-9a-fA-F]{64}$ ]]
    printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
  )
  mkdir -p data
  mkdir "$work/site"
  tar -xzf "$upload/$archive" --no-same-owner -C "$work/site"
  if ! is_app "$work/site"; then
    echo 'Standalone release is incomplete' >&2
    exit 1
  fi
  next="releases/${archive%.tar.gz}"
  if [[ -e $next || -L $next ]]; then
    # Runtime cache files may differ when the same artifact is retried.
    is_app "$next"
    cmp "$upload/$archive.sha256" "$next/.archive.sha256"
  else
    cp -- "$upload/$archive.sha256" "$work/site/.archive.sha256"
    ln -s ../../data "$work/site/data"
    mv -T -- "$work/site" "$next"
  fi
else
  next=$(readlink previous || true)
  if [[ -z $active || $next == "$active" || ! $next =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || ! is_app "$next"; then
    echo 'No previous standalone release available' >&2
    exit 1
  fi
fi

switch_to "$next"
if ! restart_and_check; then
  if [[ -n $active && $active != "$next" ]]; then
    switch_to "$active"
    if is_app "$active"; then
      restart_and_check || { echo 'Previous release failed to recover' >&2; exit 1; }
    else
      # On the first migration OpenResty can still serve the restored static site.
      echo 'Restored static release' >&2
    fi
  elif [[ -z $active ]]; then
    unlink current
  fi
  exit 1
fi

if [[ -n $active && $active != "$next" ]] && is_app "$active"; then
  ln -s -- "$active" "$work/previous"
  mv -Tf -- "$work/previous" previous
fi

if [[ $action == deploy ]]; then
  # Keep the previous healthy target first, even after a rollback or a failed build.
  previous=$(readlink previous || true)
  retained=1
  if (( keep > 1 )) && [[ $previous =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ && $previous != "$next" ]] && is_app "$previous"; then
    ((retained += 1))
  else
    previous=''
    if [[ -L previous ]]; then unlink previous; fi
  fi
  ordered=$(find releases -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -nr | cut -d' ' -f2-)
  while IFS= read -r path; do
    [[ $path =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || continue
    [[ $path != "$next" && $path != "$previous" && -f $path/.archive.sha256 ]] || continue
    if (( retained < keep )); then
      ((retained += 1))
    else
      [[ $(readlink current) != "$path" ]] || exit 1
      rm -rf -- "$path"
    fi
  done <<< "$ordered"
fi
REMOTE
