import { expect, it, vi } from 'vitest';

import {
  billingConflictIds,
  billingErrorStatus,
  billingErrorText,
} from './errors';

vi.mock('#/api/types', async () => import('../../api/types'));

function response(code: number, msg = '', data: unknown = null, status = 400) {
  return { response: { data: { code, data, msg }, status } };
}

it.each([
  [70_001, '该记录已不可用，请重新查询。'],
  [70_002, '业务校验失败，请核对输入。'],
  [70_003, '数据已变化，请重新读取并核对后再确认。'],
  [70_004, '操作编号已用于另一份登记，请先核对回执。'],
  [70_005, '当前额度、服务期间或待办状态阻止此操作。'],
])('按业务码 %i 展示对应的失败提示', (code, expected) => {
  expect(billingErrorText(response(code))).toBe(expected);
});

it('显示输入校验和处置限制的业务说明', () => {
  expect(billingErrorText(response(70_002, '金额超过预收可用额'))).toBe(
    '金额超过预收可用额',
  );
  expect(billingErrorText(response(70_005, '还有预收款待审批'))).toBe(
    '还有预收款待审批',
  );
});

it('识别 HTTP 403，拒绝按提示内容或字符串状态判断授权', () => {
  const forbidden = response(9000, '', null, 403);
  expect(billingErrorStatus(forbidden)).toBe(403);
  expect(billingErrorText(forbidden)).toBe('当前操作或对象的授权已失效。');
  expect(billingErrorStatus({ response: { status: '403' } })).toBeUndefined();
  expect(billingErrorText(response(9000, '403'))).toBe('请求失败，请重试。');
  expect(billingErrorStatus(new Error('403'))).toBeUndefined();
});

it('只从结构化冲突字段读取字符串编号，完整保留长 ID', () => {
  const id = '90071992547409931';
  expect(
    billingConflictIds(
      response(70_003, '', { conflictIds: [id, 10, null, { id }] }),
    ),
  ).toEqual([id]);
  expect(billingConflictIds(response(70_003, '', { conflictIds: id }))).toEqual(
    [],
  );
  expect(billingConflictIds(response(70_003, id))).toEqual([]);
});
