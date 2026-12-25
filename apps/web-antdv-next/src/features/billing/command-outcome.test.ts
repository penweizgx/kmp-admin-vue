import { expect, it } from 'vitest';

import { commandOutcome } from './command-outcome';

it('保留超时、断网和服务端异常的待核实状态', () => {
  for (const status of [undefined, 408, 500, 502, 504]) {
    expect(commandOutcome(status)).toBe('unknown');
  }
  expect(commandOutcome(400)).toBe('rejected');
  expect(commandOutcome(403)).toBe('rejected');
  expect(commandOutcome(409)).toBe('rejected');
});
