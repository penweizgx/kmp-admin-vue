import { describe, expect, it } from 'vitest';

import { loadLocalesMapFromDir } from './i18n';

describe('loadLocalesMapFromDir', () => {
  it('loads all locale files concurrently instead of sequentially', async () => {
    const started: string[] = [];
    const resolvers: Array<() => void> = [];

    const createDeferred = (name: string, value: Record<string, string>) => {
      return () => {
        started.push(name);
        return new Promise<{ default: Record<string, string> }>((resolve) => {
          resolvers.push(() => resolve({ default: value }));
        });
      };
    };

    const modules = {
      './langs/zh-CN/a.json': createDeferred('a', { title: 'A' }),
      './langs/zh-CN/b.json': createDeferred('b', { title: 'B' }),
      './langs/zh-CN/c.json': createDeferred('c', { title: 'C' }),
    };

    const localesMap = loadLocalesMapFromDir(
      /\.\/langs\/([^/]+)\/(.*)\.json$/,
      modules,
    );

    const loadZhCn = localesMap['zh-CN'];
    expect(loadZhCn).toBeDefined();
    const pending = loadZhCn?.();

    // All three dynamic imports should have been triggered in the same tick
    expect(started).toEqual(['a', 'b', 'c']);

    for (const resolve of resolvers) {
      resolve();
    }

    const result = await pending;
    expect(result).toEqual({
      default: {
        a: { title: 'A' },
        b: { title: 'B' },
        c: { title: 'C' },
      },
    });
  });
});
