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
if [[ $action == deploy ]]; then
  (
    cd "$upload"
    read -r digest _ < "$archive.sha256"
    [[ $digest =~ ^[0-9a-fA-F]{64}$ ]]
    printf '%s  %s\n' "$digest" "$archive" | sha256sum -c -
  )
  mkdir "$work/site"
  tar -xzf "$upload/$archive" --no-same-owner -C "$work/site"
  if [[ ! -s $work/site/index.html || ! -f $work/site/index.html || -L $work/site/index.html ]]; then
    echo 'Release requires a nonempty index.html' >&2
    exit 1
  fi
  next="releases/${archive%.tar.gz}"
  if [[ -e $next || -L $next ]]; then
    # Only accept retries of an identical release. Never replace a live directory.
    [[ -d $next && ! -L $next ]]
    diff -qr --no-dereference "$work/site" "$next"
  else
    # OpenResty may read the mounted directory under a different UID.
    chmod -R u+rwX,go+rX,go-w "$work/site"
    # tar restores the build timestamp of dist/. Order releases by publication time.
    touch "$work/site"
    mv -T -- "$work/site" "$next"
  fi
fi

ordered=$(find releases -mindepth 1 -maxdepth 1 -type d -printf '%T@ %p\n' | sort -nr | cut -d' ' -f2-)
releases=()
while IFS= read -r path; do
  [[ $path =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]] || continue
  [[ -s $path/index.html && -f $path/index.html && ! -L $path/index.html ]] || continue
  releases+=("$path")
done <<< "$ordered"

if [[ $action == rollback ]]; then
  next=''
  for path in "${releases[@]}"; do
    if [[ $path != "$active" ]]; then
      next=$path
      break
    fi
  done
  if [[ -z $active || -z $next ]]; then
    echo 'No previous release available' >&2
    exit 1
  fi
fi

# Resolve the link relative to the site root in both host and container namespaces.
ln -s -- "$next" "$work/current"
mv -Tf -- "$work/current" current
echo "current -> $next"

if [[ $action == deploy ]]; then
  retained=1
  for path in "${releases[@]}"; do
    [[ $path != "$next" ]] || continue
    if (( retained < keep )); then
      ((retained += 1))
    else
      [[ $(readlink current) != "$path" ]] || exit 1
      rm -rf -- "$path"
    fi
  done
fi
REMOTE
