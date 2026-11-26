#!/usr/bin/env bash
# Redeploy the committed HEAD to the production VPS.
# Usage (from the repo root, Git Bash): deploy/deploy.sh
# Requires SSH access as root; secrets stay in /opt/o-jester/.env.production on the VPS.
set -euo pipefail

VPS_HOST="${VPS_HOST:-root@72.61.200.133}"
SSH_KEY="${SSH_KEY:-$HOME/.ssh/ojester_vps}"
APP_DIR=/opt/o-jester
SSH=(ssh -i "$SSH_KEY" "$VPS_HOST")

cd "$(git rev-parse --show-toplevel)"
if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "Working tree has uncommitted changes; commit them first (only HEAD is deployed)." >&2
  exit 1
fi

archive="$(mktemp -t ojester.XXXXXX).tgz"
trap 'rm -f "$archive"' EXIT
git archive --format=tar.gz -o "$archive" HEAD
echo "Uploading $(git rev-parse --short HEAD)..."
scp -q -i "$SSH_KEY" "$archive" "$VPS_HOST:/tmp/ojester.tgz"

"${SSH[@]}" bash -s <<REMOTE
set -euo pipefail
cd $APP_DIR
# Replace code but keep the production env file.
find . -mindepth 1 -maxdepth 1 ! -name .env.production -exec rm -rf {} +
tar -xzf /tmp/ojester.tgz && rm /tmp/ojester.tgz
docker build -q -t o-jester:latest . >/dev/null
docker rm -f o-jester >/dev/null 2>&1 || true
docker run -d --name o-jester --restart unless-stopped \
  --env-file .env.production -v ojester-data:/data \
  -p 127.0.0.1:4000:4000 o-jester:latest >/dev/null
if ! cmp -s deploy/Caddyfile /etc/caddy/Caddyfile; then
  cp deploy/Caddyfile /etc/caddy/Caddyfile && systemctl reload caddy
fi
sleep 10
docker logs o-jester 2>&1 | grep -E "INFO  \[server\]|WARN|ERROR" | tail -5
curl -fsS http://127.0.0.1:4000/api/health && echo
REMOTE
echo "Deployed to https://www.o-jester.com"
