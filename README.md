# claude-agent

Chạy một server API tương thích Anthropic trên máy local, sử dụng tài khoản Claude Code của bạn — không cần API key trả tiền.

## Yêu cầu

- Node.js >= 18
- [Claude Code CLI](https://docs.anthropic.com/en/docs/claude-code) đã cài và đã đăng nhập

```bash
# Cài Claude Code (nếu chưa có)
npm install -g @anthropic-ai/claude-code

# Đăng nhập tài khoản Anthropic
claude setup-token
```

## Cài đặt

```bash
# Copy lên VPS
scp cli/claude-agent-0.1.0.tgz user@your-vps:/tmp/

# Cài trên VPS
npm install -g claude-agent-0.1.0.tgz
```

Hoặc build từ source:

```bash
pnpm install
pnpm --filter @cli-anthropic/shared build
pnpm --filter claude-agent build
npm install -g ./cli/claude-agent-0.1.0.tgz
```

## Sử dụng

### 1. Khởi tạo config cho project

Chạy lệnh này trong thư mục project của bạn:

```bash
cd /path/to/your/project
claude-agent key gen
```

Lệnh này sẽ:
- Tạo file config `.a-team/config.json` trong thư mục hiện tại
- Sinh API key dạng `atk_...` và lưu vào `~/.a-team/agents/<id>.key`
- In ra key để bạn copy

```
✔ API key generated:

  ANTHROPIC_API_KEY=atk_1fd5436d...
```

### 2. Khởi động server

```bash
claude-agent start
```

Sau khi start, server sẽ in ra thông tin để copy:

```
✔ Agent 'my-project' started

ANTHROPIC_BASE_URL=http://localhost:52341
ANTHROPIC_API_KEY=atk_1fd5436d...
```

Tùy chọn:
- `--port <số>` — chỉ định port cố định (mặc định: random)
- `--verbose` — hiện log debug

### 3. Dùng với Anthropic SDK

Copy 2 dòng env từ output của `start` vào terminal hoặc file `.env`:

```bash
export ANTHROPIC_BASE_URL=http://localhost:52341
export ANTHROPIC_API_KEY=atk_1fd5436d...
```

Sau đó dùng Anthropic SDK như bình thường:

```typescript
import Anthropic from '@anthropic-ai/sdk'

const client = new Anthropic()
// SDK tự đọc ANTHROPIC_BASE_URL và ANTHROPIC_API_KEY từ env

const message = await client.messages.create({
  model: 'claude-opus-4-6',
  max_tokens: 1024,
  messages: [{ role: 'user', content: 'Hello!' }],
})
console.log(message.content[0].text)
```

Hỗ trợ cả streaming:

```typescript
const stream = client.messages.stream({
  model: 'claude-opus-4-6',
  max_tokens: 1024,
  messages: [{ role: 'user', content: 'Hello!' }],
})

for await (const chunk of stream) {
  if (chunk.type === 'content_block_delta') {
    process.stdout.write(chunk.delta.text)
  }
}
```

### 4. Dừng server

```bash
claude-agent stop
```

## Quản lý API key

```bash
# Tạo key mới (sẽ báo lỗi nếu đã có key)
claude-agent key gen

# Ghi đè key cũ
claude-agent key gen --force

# Thu hồi key (server sẽ từ chối tất cả request cho đến khi gen key mới)
claude-agent key revoke
```

## Cấu trúc file

```
<project>/
└── .a-team/
    └── config.json       # config của agent (agentId, apiKeyHash...)

~/.a-team/
└── agents/
    ├── <agentId>.key     # plain API key (chỉ owner đọc được, mode 0600)
    └── <agentId>.pid     # PID của server đang chạy
```

## Chạy nền với PM2

Mặc định `claude-agent start` sẽ dừng khi đóng terminal. Dùng PM2 để chạy nền và tự động restart khi crash:

```bash
# Cài pm2 nếu chưa có
npm install -g pm2

# Chạy claude-agent với pm2 (dùng --port cố định để port không đổi sau restart)
pm2 start claude-agent --name "claude-agent" -- start --port 52341

# Tự động khởi động lại khi máy reboot
pm2 startup
pm2 save
```

Quản lý:

```bash
pm2 status              # xem trạng thái
pm2 logs claude-agent   # xem logs
pm2 restart claude-agent
pm2 stop claude-agent
```

## Lưu ý

- Server chỉ chạy khi bạn giữ terminal mở. Để chạy nền dùng `tmux`, `screen`, hoặc PM2 (xem phần trên).
- Model truyền vào request (ví dụ `claude-opus-4-6`) được bỏ qua — mọi request đều dùng tài khoản Claude Code của bạn.
- Mỗi thư mục project có một agent ID riêng, key riêng.
