#!/usr/bin/env bash
set -euo pipefail

port=${PERF_PORT:-8900}
url="http://127.0.0.1:$port/pdf-editor/"
report_dir=reports/k6
mkdir -p "$report_dir"
rm -f "$report_dir/result.json" "$report_dir/performance.html"
npm run build

page=$(mktemp)
python3 -m http.server "$port" --bind 127.0.0.1 --directory .pages >/dev/null 2>&1 &
server_pid=$!
cleanup() {
  kill "$server_pid" 2>/dev/null || true
  wait "$server_pid" 2>/dev/null || true
  rm -f "$page"
}
trap cleanup EXIT

curl --silent --fail --retry 5 --retry-connrefused --retry-delay 1 "$url" -o "$page"
if ! kill -0 "$server_pid" 2>/dev/null || [[ $(head -c 15 "$page") != '<!DOCTYPE html>' ]] || ! cmp -s "$page" .pages/pdf-editor/index.html; then
  echo "The built index.html could not be verified at $url" >&2
  exit 1
fi

APP_URL="$url" K6_NO_USAGE_REPORT=true K6_WEB_DASHBOARD=true \
  K6_WEB_DASHBOARD_PORT=-1 K6_WEB_DASHBOARD_PERIOD=1s \
  K6_WEB_DASHBOARD_EXPORT="$report_dir/performance.html" k6 run --address 127.0.0.1:0 performance.k6.js
echo "Reports: $report_dir/result.json and $report_dir/performance.html"
