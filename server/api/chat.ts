import Anthropic from '@anthropic-ai/sdk'
import { cors, fail, lockedOut } from '../lib/guard.js'

type Params = Parameters<Anthropic['beta']['messages']['stream']>[0]

const MODELS = ['claude-opus-5-6', 'claude-sonnet-5-6', 'claude-haiku-5-5']
const EFFORTS = ['low', 'medium', 'high']
const MAX_BODY = 400_000

export function OPTIONS(request: Request) {
  return new Response(null, { status: 204, headers: cors(request) })
}

function explain(e: unknown): string {
  if (e instanceof Anthropic.AuthenticationError) return 'Claude said no to the API key. Check it in Vercel.'
  if (e instanceof Anthropic.PermissionDeniedError) return "This API key isn't allowed to use that model."
  if (e instanceof Anthropic.RateLimitError) return 'Too many messages at once. Wait a minute and try again.'
  if (e instanceof Anthropic.BadRequestError) {
    return /credit balance/i.test(e.message) ? 'The Claude account is out of credits.' : "Claude couldn't read that message. Try clearing the chat."
  }
  if (e instanceof Anthropic.APIConnectionError) return "The server couldn't reach Claude. Try again."
  if (e instanceof Anthropic.APIError) return 'Claude is having a rough moment. Try again soon.'
  return 'Something broke on the server. Try again.'
}

export async function POST(request: Request) {
  const locked = lockedOut(request)
  if (locked) return locked

  const raw = await request.text()
  if (raw.length > MAX_BODY) return fail(request, 413, 'That chat got too long. Clear it and start fresh.')

  let body: Record<string, unknown>
  try {
    body = JSON.parse(raw)
  } catch {
    return fail(request, 400, "The server couldn't read that request.")
  }
  const { model, effort, system, messages, tools, schema } = body
  if (
    typeof model !== 'string' || !MODELS.includes(model) ||
    typeof effort !== 'string' || !EFFORTS.includes(effort) ||
    typeof system !== 'string' ||
    !Array.isArray(messages) || !messages.length
  ) {
    return fail(request, 400, 'That request is missing something.')
  }

  const params: Params = {
    model,
    system,
    messages: messages as Params['messages'],
    max_tokens: 16_000,
    output_config: {
      effort: effort as 'low' | 'medium' | 'high',
      ...(schema ? { format: { type: 'json_schema' as const, schema: schema as Record<string, unknown> } } : {}),
    },
    ...(Array.isArray(tools) && tools.length ? { tools: tools as Params['tools'] } : {}),
    // If a safety filter trips by mistake, let another Claude model take the turn. Haiku has no fallback.
    ...(model === 'claude-haiku-5-5' ? {} : { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }),
  }

  const client = new Anthropic()
  const encoder = new TextEncoder()
  const inputOf = (u: { input_tokens: number; cache_creation_input_tokens?: number | null; cache_read_input_tokens?: number | null }) =>
    u.input_tokens + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0)
  const stream = client.beta.messages.stream(params, { signal: request.signal })

  const out = new ReadableStream({
    async start(controller) {
      const push = (o: unknown) => controller.enqueue(encoder.encode(JSON.stringify(o) + '\n'))
      const startedAt = Date.now()
      try {
        for await (const event of stream) {
          if (event.type === 'message_start') push({ t: 'start', input: inputOf(event.message.usage) })
          if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') push({ t: 'text', v: event.delta.text })
        }
        const final = await stream.finalMessage()
        const u = final.usage
        push({
          t: 'done',
          content: final.content,
          stop: final.stop_reason,
          input: inputOf(u),
          output: u.output_tokens,
        })
        console.log('chat ok', { model, ms: Date.now() - startedAt, output: u.output_tokens })
      } catch (e) {
        if (!request.signal.aborted) {
          console.error('chat failed', { model, status: e instanceof Anthropic.APIError ? e.status : undefined, message: e instanceof Error ? e.message : String(e) })
          push({ t: 'error', v: explain(e) })
        }
      } finally {
        try {
          controller.close()
        } catch {
          // The browser already hung up.
        }
      }
    },
    cancel() {
      stream.abort()
    },
  })

  return new Response(out, {
    headers: { ...cors(request), 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store' },
  })
}
