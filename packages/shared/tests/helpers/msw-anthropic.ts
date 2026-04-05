import { http, HttpResponse } from 'msw'

const ANTHROPIC_BASE = 'https://api.anthropic.com'

export function anthropicSSEStream(chunks: string[]): ReadableStream {
  const encoder = new TextEncoder()
  return new ReadableStream({
    start(controller) {
      controller.enqueue(
        encoder.encode(
          `event: message_start\ndata: ${JSON.stringify({
            type: 'message_start',
            message: {
              id: 'msg_mock',
              type: 'message',
              role: 'assistant',
              content: [],
              model: 'claude-sonnet-4-20250514',
              usage: { input_tokens: 10, output_tokens: 0 },
            },
          })}\n\n`
        )
      )
      controller.enqueue(
        encoder.encode(
          `event: content_block_start\ndata: ${JSON.stringify({
            type: 'content_block_start',
            index: 0,
            content_block: { type: 'text', text: '' },
          })}\n\n`
        )
      )
      for (const chunk of chunks) {
        controller.enqueue(
          encoder.encode(
            `event: content_block_delta\ndata: ${JSON.stringify({
              type: 'content_block_delta',
              index: 0,
              delta: { type: 'text_delta', text: chunk },
            })}\n\n`
          )
        )
      }
      controller.enqueue(
        encoder.encode(
          `event: content_block_stop\ndata: ${JSON.stringify({ type: 'content_block_stop', index: 0 })}\n\n`
        )
      )
      controller.enqueue(
        encoder.encode(
          `event: message_delta\ndata: ${JSON.stringify({
            type: 'message_delta',
            delta: { stop_reason: 'end_turn' },
            usage: { output_tokens: chunks.length },
          })}\n\n`
        )
      )
      controller.enqueue(
        encoder.encode(
          `event: message_stop\ndata: ${JSON.stringify({ type: 'message_stop' })}\n\n`
        )
      )
      controller.close()
    },
  })
}

export function anthropicStreamHandler(chunks: string[]) {
  return http.post(`${ANTHROPIC_BASE}/v1/messages`, () => {
    return new HttpResponse(anthropicSSEStream(chunks), {
      status: 200,
      headers: { 'Content-Type': 'text/event-stream' },
    })
  })
}

export function anthropicErrorHandler(status: number, message: string) {
  return http.post(`${ANTHROPIC_BASE}/v1/messages`, () => {
    return new HttpResponse(
      JSON.stringify({ error: { message } }),
      { status }
    )
  })
}
