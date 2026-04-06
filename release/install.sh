#!/bin/bash
set -e

BASE_URL="http://27.0.15.113:52341"
TGZ_FILE="claude-agent-0.1.0.tgz"
TMP_PATH="/tmp/$TGZ_FILE"
PORT=52341

# Helper: chạy npm install -g, tự sudo nếu bị EACCES
npm_install_g() {
  if npm install -g "$@" 2>/tmp/_npm_err; then
    return 0
  fi
  if grep -q "EACCES" /tmp/_npm_err; then
    echo "     (Thiếu quyền, thử lại với sudo...)"
    sudo npm install -g "$@"
  else
    cat /tmp/_npm_err >&2
    return 1
  fi
}

echo "======================================"
echo "  Claude Agent - Auto Installer"
echo "======================================"
echo ""

# ── Bước 1: Kiểm tra Node.js ──────────────────────────────────────────────────
echo "[1/5] Kiểm tra Node.js..."
if ! command -v node &>/dev/null; then
  echo "ERROR: Node.js chưa được cài. Cần Node.js >= 18."
  echo "       Cài tại: https://nodejs.org"
  exit 1
fi

NODE_VER=$(node -e "process.exit(parseInt(process.versions.node) < 18 ? 1 : 0)" 2>/dev/null && echo ok || echo fail)
if [ "$NODE_VER" = "fail" ]; then
  echo "ERROR: Node.js phiên bản quá cũ. Cần >= 18 (hiện tại: $(node -v))"
  exit 1
fi
echo "     OK — Node.js $(node -v)"

# ── Bước 2: Kiểm tra Claude Code ──────────────────────────────────────────────
echo "[2/5] Kiểm tra Claude Code CLI..."
if ! command -v claude &>/dev/null; then
  echo "     Chưa có Claude Code. Đang cài..."
  npm_install_g @anthropic-ai/claude-code
  echo "     Đã cài Claude Code."
  echo ""
  echo "     QUAN TRỌNG: Chạy lệnh sau để đăng nhập trước khi tiếp tục:"
  echo "       claude setup-token"
  echo ""
  read -rp "     Nhấn Enter sau khi đã đăng nhập Claude Code..."
else
  echo "     OK — $(claude --version 2>/dev/null || echo 'claude found')"
fi

# ── Bước 3: Tải package ───────────────────────────────────────────────────────
echo "[3/5] Tải $TGZ_FILE..."
if command -v curl &>/dev/null; then
  curl -fsSL "$BASE_URL/$TGZ_FILE" -o "$TMP_PATH"
elif command -v wget &>/dev/null; then
  wget -q "$BASE_URL/$TGZ_FILE" -O "$TMP_PATH"
else
  echo "ERROR: Cần curl hoặc wget để tải file."
  exit 1
fi
echo "     OK — Đã tải về $TMP_PATH"

# ── Bước 4: Cài package ───────────────────────────────────────────────────────
echo "[4/5] Cài claude-agent..."
npm_install_g "$TMP_PATH"
echo "     OK — claude-agent đã cài xong"

# ── Bước 5: Cài PM2 và khởi động server ──────────────────────────────────────
echo "[5/5] Cài PM2 và khởi động server..."
if ! command -v pm2 &>/dev/null; then
  npm_install_g pm2
fi

# Tạo API key cho thư mục hiện tại
echo ""
echo "======================================"
echo "  Tạo API key cho project"
echo "======================================"
WORKDIR="${1:-$PWD}"
echo "     Project dir: $WORKDIR"
cd "$WORKDIR"
API_KEY=$(claude-agent key gen --force | grep -oE 'sk-ant-[A-Za-z0-9_-]+')

echo ""
echo "     Khởi động server với PM2 trên port $PORT..."
CLAUDE_AGENT_BIN=$(which claude-agent)
pm2 delete claude-agent 2>/dev/null || true
pm2 start "$CLAUDE_AGENT_BIN" --name "claude-agent" --interpreter node -- start --port "$PORT"
pm2 startup 2>/dev/null || true
pm2 save

echo ""
echo "======================================"
echo "  Cài đặt hoàn tất!"
echo "======================================"
echo ""
echo "  Server đang chạy tại: http://localhost:$PORT"
echo ""
echo "  Kiểm tra:"
echo "    pm2 status"
echo "    pm2 logs claude-agent"
echo ""
echo "  Dùng với Anthropic SDK:"
echo "    export ANTHROPIC_BASE_URL=http://localhost:$PORT"
echo "    export ANTHROPIC_API_KEY=$API_KEY"
echo ""
echo "  Test ngay với curl:"
echo "    curl http://localhost:$PORT/v1/messages \\"
echo "      -H \"x-api-key: $API_KEY\" \\"
echo "      -H \"content-type: application/json\" \\"
echo "      -d '{\"model\":\"claude-opus-4-6\",\"max_tokens\":64,\"messages\":[{\"role\":\"user\",\"content\":\"Say hi\"}]}'"
echo ""
