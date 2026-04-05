#!/bin/bash
set -e

REMOTE_USER="root"
REMOTE_HOST="27.0.15.113"
REMOTE_DIR="/apps/cli-anthropic-sdk"
LOCAL_RELEASE_DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=52341

echo "==> Deploying release files to $REMOTE_USER@$REMOTE_HOST:$REMOTE_DIR"

# Create remote directory
ssh "$REMOTE_USER@$REMOTE_HOST" "mkdir -p $REMOTE_DIR"

# Copy all files in release folder
scp "$LOCAL_RELEASE_DIR"/* "$REMOTE_USER@$REMOTE_HOST:$REMOTE_DIR/"

echo "==> Files uploaded:"
ssh "$REMOTE_USER@$REMOTE_HOST" "ls -lh $REMOTE_DIR"

# Setup and start static file server with pm2
ssh "$REMOTE_USER@$REMOTE_HOST" bash <<EOF
set -e

cd $REMOTE_DIR

# Install pm2 and serve if not present
if ! command -v pm2 &>/dev/null; then
  npm install -g pm2
fi

if ! command -v serve &>/dev/null; then
  npm install -g serve
fi

# Stop existing instance if running
pm2 delete cli-release-server 2>/dev/null || true

# Start static file server
pm2 start serve --name cli-release-server -- -s $REMOTE_DIR -l $PORT --no-clipboard

pm2 save

echo ""
echo "==> Server running at http://$REMOTE_HOST:$PORT"
echo "==> Files available:"
ls -lh $REMOTE_DIR
EOF

echo ""
echo "==> Deploy complete!"
echo "==> Download URL: http://$REMOTE_HOST:$PORT/claude-agent-0.1.0.tgz"
