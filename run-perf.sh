#!/usr/bin/env bash

PORT=8899
PID=""
cleanup() {
  echo "Shutting down server..."
  if [ -n "$PID" ]; then
    kill $PID 2>/dev/null || true
    wait $PID 2>/dev/null || true
  fi
}
trap cleanup EXIT

# Create reports directory
mkdir -p reports/k6

# Start simple HTTP server
echo "Starting server on port $PORT..."
python3 -m http.server $PORT &>/dev/null &
PID=$!
sleep 2

# Verify server is up using temp file to avoid pipe issues
TMPFILE=$(mktemp)
curl -s "http://localhost:$PORT/index.html" > "$TMPFILE" 2>/dev/null || true
if [ ! -s "$TMPFILE" ] || ! grep -q "DOCTYPE" "$TMPFILE"; then
  echo "ERROR: Server failed to start or index.html not found"
  rm -f "$TMPFILE"
  exit 1
fi
SIZE=$(wc -c < "$TMPFILE")
echo "Server is running, index.html size: $SIZE bytes"
rm -f "$TMPFILE"

# Run k6
echo "Running k6 performance tests..."
APP_URL="http://localhost:$PORT/index.html" \
  k6 run performance.k6.js

echo "✅ Performance tests complete"
echo "   Report: reports/k6/performance.html"
