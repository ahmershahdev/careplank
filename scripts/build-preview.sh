#!/usr/bin/env bash
set -euo pipefail

docker build --tag careplank:preview \
  --label "org.opencontainers.image.source=https://github.com/${GITHUB_REPOSITORY:-ahmershahdev/careplank}" \
  --label "org.opencontainers.image.revision=${GITHUB_SHA:-$(git rev-parse HEAD)}" \
  --label "org.opencontainers.image.version=${VERSION:-local}" \
  --label "org.opencontainers.image.licenses=Apache-2.0" \
  --label "org.opencontainers.image.description=Careplank local clinic demo for synthetic data" .

origin=http://127.0.0.1:14311
container=$(docker run --detach --rm -p 127.0.0.1:14311:3000 \
  -e APP_ORIGIN="$origin" -e DEMO_MODE=true -e LOCAL_CONTAINER_DEMO=true careplank:preview)
trap 'docker stop "$container" >/dev/null' EXIT
curl -fsS --retry 10 --retry-all-errors --retry-delay 1 --max-time 5 "$origin/health"
page=$(curl -fsS --max-time 10 "$origin/demo")
grep -qi 'patient' <<< "$page"
grep -qi 'administrator' <<< "$page"
