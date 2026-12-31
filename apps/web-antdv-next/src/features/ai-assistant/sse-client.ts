import type {
  AiHealthInfo,
  AiLocale,
  AiMetadataPayload,
  AiRequestHeadersContext,
  ParsedSseFrame,
} from './types';

export function resolveAiBaseUrl(explicitBaseUrl?: string): string {
  const raw = (
    explicitBaseUrl ??
    import.meta.env?.VITE_AI_API_BASE_URL ??
    ''
  ).trim();
  return raw ? raw.replace(/\/+$/, '') : '';
}

export function normalizeAiLocale(locale?: string): AiLocale {
  return locale === 'en-US' ? 'en-US' : 'zh-CN';
}

export function buildAiRequestHeaders(
  ctx: AiRequestHeadersContext,
): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: 'text/event-stream',
    'Content-Type': 'application/json',
  };
  if (ctx.accessToken) {
    headers.Authorization = `Bearer ${ctx.accessToken}`;
  }
  if (ctx.tenantId) {
    headers['X-Tenant-Id'] = ctx.tenantId;
  }
  if (ctx.campusId) {
    headers['X-Campus-Id'] = ctx.campusId;
  }
  return headers;
}

/**
 * 解析 SSE 流增量文本缓冲：返回所有完整事件帧以及尚未结束的尾部残余字符串。
 * 兼容 LF (`\n\n`) 与 CRLF (`\r\n\r\n`) 分隔符。
 */
export function parseSseBuffer(buffer: string): {
  frames: ParsedSseFrame[];
  remainder: string;
} {
  const normalized = buffer.replaceAll('\r\n', '\n');
  const blocks = normalized.split('\n\n');
  const remainder = blocks.pop() ?? '';
  const frames: ParsedSseFrame[] = [];

  for (const block of blocks) {
    if (!block.trim()) continue;
    let event = 'message';
    const dataLines: string[] = [];

    for (const line of block.split('\n')) {
      if (line.startsWith(':')) continue;
      if (line.startsWith('event:')) {
        event = line.slice(6).trim();
      } else if (line.startsWith('data:')) {
        dataLines.push(line.slice(5).trimStart());
      }
    }

    if (dataLines.length > 0) {
      frames.push({ data: dataLines.join('\n'), event });
    }
  }

  return { frames, remainder };
}

export async function fetchAiHealth(
  explicitBaseUrl?: string,
  signal?: AbortSignal,
): Promise<AiHealthInfo> {
  const url = `${resolveAiBaseUrl(explicitBaseUrl)}/api/ai/health`;
  const resp = await fetch(url, {
    headers: { Accept: 'application/json' },
    method: 'GET',
    signal,
  });
  if (!resp.ok) {
    throw new Error(`AI 服务状态异常（HTTP ${resp.status}）`);
  }
  return (await resp.json()) as AiHealthInfo;
}

export interface StreamAiChatOptions {
  baseUrl?: string;
  context: AiRequestHeadersContext;
  locale?: string;
  message: string;
  onDone?: () => void;
  onMetadata?: (payload: AiMetadataPayload) => void;
  onToken: (chunk: string) => void;
  signal?: AbortSignal;
  threadId: string;
}

export async function streamAiChat(
  options: StreamAiChatOptions,
): Promise<void> {
  const url = `${resolveAiBaseUrl(options.baseUrl)}/api/ai/chat/stream`;
  const resp = await fetch(url, {
    body: JSON.stringify({
      locale: normalizeAiLocale(options.locale),
      message: options.message,
      thread_id: options.threadId,
    }),
    headers: buildAiRequestHeaders(options.context),
    method: 'POST',
    signal: options.signal,
  });

  if (!resp.ok) {
    throw new Error(`请求 AI 助手失败（HTTP ${resp.status}）`);
  }
  if (!resp.body) {
    throw new Error('浏览器未返回流式响应体');
  }

  const reader = resp.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const dispatchFrame = (frame: ParsedSseFrame) => {
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(frame.data) as Record<string, unknown>;
    } catch {
      return;
    }

    if (frame.event === 'token' && typeof parsed.content === 'string') {
      options.onToken(parsed.content);
    } else if (frame.event === 'metadata') {
      options.onMetadata?.(parsed as unknown as AiMetadataPayload);
    } else if (frame.event === 'done') {
      options.onDone?.();
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const { frames, remainder } = parseSseBuffer(buffer);
    buffer = remainder;
    for (const frame of frames) {
      dispatchFrame(frame);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    const { frames } = parseSseBuffer(`${buffer}\n\n`);
    for (const frame of frames) {
      dispatchFrame(frame);
    }
  }
}
