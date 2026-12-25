export const SEARCH_DEBOUNCE_MS = 300;

export interface DebouncedRunner {
  cancel(): void;
  schedule(): void;
}

export function createDebouncedRunner(
  task: () => void,
  delay = SEARCH_DEBOUNCE_MS,
): DebouncedRunner {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const cancel = () => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  return {
    cancel,
    schedule() {
      cancel();
      timer = setTimeout(() => {
        timer = undefined;
        task();
      }, delay);
    },
  };
}

export interface LatestRequestGate {
  begin(): number;
  isLatest(token: number): boolean;
}

export function createLatestRequestGate(): LatestRequestGate {
  let latest = 0;
  return {
    begin: () => ++latest,
    isLatest: (token) => token === latest,
  };
}

export interface LatestRequestHooks<T> {
  onError?: (error: unknown) => void;
  onResult: (result: T) => void;
  onSettled?: () => void;
}

/** 失效请求的成功、失败和收尾均不写回；失效也可发生在防抖期间。 */
export function createLatestRequest() {
  const gate = createLatestRequestGate();
  return {
    invalidate: () => {
      gate.begin();
    },
    async run<T>(
      fetch: () => Promise<T>,
      hooks: LatestRequestHooks<T>,
    ): Promise<void> {
      const token = gate.begin();
      try {
        const result = await fetch();
        if (gate.isLatest(token)) hooks.onResult(result);
      } catch (error) {
        if (gate.isLatest(token)) hooks.onError?.(error);
      } finally {
        if (gate.isLatest(token)) hooks.onSettled?.();
      }
    },
  };
}
