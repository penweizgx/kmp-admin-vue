import { describe, expect, it } from 'vitest';

import {
  buildAiRequestHeaders,
  normalizeAiLocale,
  parseSseBuffer,
  resolveAiBaseUrl,
} from './sse-client';

describe('ai assistant sse client', () => {
  it('parses complete sse frames and keeps trailing partial chunk', () => {
    const raw = [
      'event: token\ndata: {"content":"你好"}\n\n',
      'event: metadata\ndata: {"intent":"navigation","navigations":[]}\n\n',
      'event: token\ndata: {"content":"半包',
    ].join('');

    const { frames, remainder } = parseSseBuffer(raw);
    expect(frames).toHaveLength(2);
    expect(frames[0]).toEqual({ data: '{"content":"你好"}', event: 'token' });
    expect(frames[1]).toEqual({
      data: '{"intent":"navigation","navigations":[]}',
      event: 'metadata',
    });
    expect(remainder).toBe('event: token\ndata: {"content":"半包');
  });

  it('handles crlf line endings and comment heartbeats', () => {
    const raw = ': keepalive\r\nevent: done\r\ndata: {"ok":true}\r\n\r\n';
    const { frames, remainder } = parseSseBuffer(raw);
    expect(frames).toEqual([{ data: '{"ok":true}', event: 'done' }]);
    expect(remainder).toBe('');
  });

  it('builds auth, tenant, and campus headers only when present', () => {
    expect(
      buildAiRequestHeaders({
        accessToken: 'tok-1',
        campusId: '3001',
        tenantId: '1001',
      }),
    ).toEqual({
      Accept: 'text/event-stream',
      Authorization: 'Bearer tok-1',
      'Content-Type': 'application/json',
      'X-Campus-Id': '3001',
      'X-Tenant-Id': '1001',
    });

    expect(buildAiRequestHeaders({})).toEqual({
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    });
  });

  it('normalizes locale and strips trailing slash from base url', () => {
    expect(normalizeAiLocale('en-US')).toBe('en-US');
    expect(normalizeAiLocale('zh-CN')).toBe('zh-CN');
    expect(normalizeAiLocale('ko-KR')).toBe('zh-CN');
    expect(resolveAiBaseUrl('http://127.0.0.1:8090///')).toBe(
      'http://127.0.0.1:8090',
    );
  });
});
