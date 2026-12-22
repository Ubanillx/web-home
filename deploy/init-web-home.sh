#!/usr/bin/env bash
set -euo pipefail

# Run prepare before publishing the first standalone release, then activate after it is healthy.
[[ $EUID == 0 ]] || { echo 'Run with sudo' >&2; exit 1; }
cd -- "$(dirname -- "$0")"
site=/opt/1panel/www/sites/web-home
config=/opt/1panel/www/conf.d/web-home.conf
container=1Panel-openresty-HQZX
nginx=/usr/local/openresty/nginx/sbin/nginx
unit=/etc/systemd/system/web-home.service
rules=/etc/sudoers.d/web-home
exec 9>/run/lock/web-home-init.lock
flock -x 9
work=$(mktemp -d /run/web-home-init.XXXXXXXXXX)
trap 'rm -rf -- "$work"' EXIT

reload_site() {
  local candidate=$1
  [[ -f $config && ! -L $config ]]
  if cmp -s "$candidate" "$config"; then
    docker exec "$container" "$nginx" -t
    return
  fi
  cp -p -- "$config" "$work/original"
  install -m 0644 "$candidate" "$config.new"
  mv -Tf -- "$config.new" "$config"
  if docker exec "$container" "$nginx" -t && docker exec "$container" "$nginx" -s reload; then
    return
  fi
  cp -p -- "$work/original" "$config.new"
  mv -Tf -- "$config.new" "$config"
  docker exec "$container" "$nginx" -t && docker exec "$container" "$nginx" -s reload
  exit 1
}

case ${1:-} in
  prepare)
    id web-home >/dev/null
    getent group web-home >/dev/null
    node_path=$(command -v node)
    [[ $node_path =~ ^/usr/(local/)?bin/node$ ]] || { echo 'Check system Node path' >&2; exit 1; }
    "$node_path" --version
    "$node_path" -e 'const [major,minor]=process.versions.node.split(".").map(Number);process.exit(major>22 || (major===22 && minor>=12) ? 0 : 1)'
    [[ $(docker inspect -f '{{.HostConfig.NetworkMode}}' "$container") == host ]] || { echo 'OpenResty needs host networking to reach loopback' >&2; exit 1; }
    listeners=$(ss -H -ltn 'sport = :3010')
    if [[ -n $listeners ]] && ! systemctl is-active --quiet web-home.service; then
      echo 'Local port 3010 is already in use' >&2
      exit 1
    fi
    sed "s|^ExecStart=/usr/bin/node |ExecStart=$node_path |" web-home.service > "$work/web-home.service"
    systemd-analyze verify "$work/web-home.service"
    visudo -cf sudoers.web-home
    install -m 0440 sudoers.web-home "$rules.new"
    mv -Tf -- "$rules.new" "$rules"
    install -m 0644 "$work/web-home.service" "$unit"
    systemctl daemon-reload
    systemctl enable web-home.service
    # Keep the static site accessible while Jenkins switches current to a Node release.
    if [[ -s $site/current/index.html && ! -e $site/current/server.js ]]; then
      static=$(readlink "$site/current")
      [[ $static =~ ^releases/[a-zA-Z0-9][a-zA-Z0-9_.-]*$ ]]
      sed "s|root /www/sites/web-home/current;|root /www/sites/web-home/$static;|" "$config" > "$work/static.conf"
      grep -Fq "root /www/sites/web-home/$static;" "$work/static.conf"
      reload_site "$work/static.conf"
    fi
    ;;
  activate)
    systemctl is-active --quiet web-home.service
    [[ $(curl -fsS --noproxy '*' --max-time 5 -w '%{http_code}' http://127.0.0.1:3010/healthz) == ok200 ]]
    reload_site openresty-web-home.conf
    ;;
  *) echo 'Expected prepare or activate' >&2; exit 2 ;;
esac
