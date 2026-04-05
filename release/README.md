# Setup claude-agent trên VPS

## Yêu cầu

- Node.js >= 18
- Claude Code CLI đã cài và đã đăng nhập

## Bước 1 — Cài Claude Code trên VPS

```bash
npm install -g @anthropic-ai/claude-code
claude setup-token
```

## Bước 2 — Copy package lên VPS

```bash
# Chạy trên máy local
scp cli/claude-agent-0.1.0.tgz user@your-vps:/tmp/
```

## Bước 3 — Cài package trên VPS

```bash
npm install -g /tmp/claude-agent-0.1.0.tgz
```

## Bước 4 — Tạo API key cho project

```bash
cd /path/to/your/project
claude-agent key gen
```

Output sẽ in ra key, ví dụ:

```
ANTHROPIC_API_KEY=sk-ant-1fd5436d...
```

## Bước 5 — Cài PM2 và chạy server nền

```bash
npm install -g pm2

# Chạy với port cố định (quan trọng để port không đổi sau restart)
pm2 start claude-agent --name "claude-agent" -- start --port 52341

# Tự động khởi động lại khi VPS reboot
pm2 startup
pm2 save
```

## Bước 6 — Kiểm tra server hoạt động

Thay `atk_1fd5436d...` bằng key vừa tạo ở Bước 4:

```bash
curl http://localhost:52341/v1/messages \
  -H "x-api-key: sk-ant-1fd5436d..." \
  -H "content-type: application/json" \
  -d '{
    "model": "claude-opus-4-6",
    "max_tokens": 64,
    "messages": [{"role": "user", "content": "Say hi"}]
  }'
```

Nếu thành công sẽ trả về JSON có `"type": "message"` và nội dung trả lời.

## Bước 7 — Dùng với Anthropic SDK

Set 2 biến env sau (lấy key từ Bước 4, port từ Bước 5):

```bash
export ANTHROPIC_BASE_URL=http://localhost:52341
export ANTHROPIC_API_KEY=sk-ant-1fd5436d...
```

Hoặc thêm vào file `.env` của project.

Dùng SDK như bình thường:

```typescript
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()

const message = await client.messages.create({
  model: 'claude-opus-4-6',
  max_tokens: 1024,
  messages: [{ role: 'user', content: 'Hello!' }],
})
console.log(message.content[0].text)
```

## Quản lý

```bash
pm2 status              # xem trạng thái
pm2 logs claude-agent   # xem logs
pm2 restart claude-agent
pm2 stop claude-agent

claude-agent key gen --force   # tạo lại key
claude-agent key revoke        # thu hồi key
```
