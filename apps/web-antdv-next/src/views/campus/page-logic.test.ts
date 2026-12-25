import type {
  CampusConfigKeyDescriptor,
  CampusConfigValue,
} from '../../api/campus';

import { describe, expect, it } from 'vitest';

import { ErrorCode } from '../../api/types';
import { buildCampusConfigReviseValues } from './page-logic';
import {
  extractCampusFieldErrors,
  isCampusStageRequiredError,
  isOrgNodeNotFoundError,
} from './utils/form-errors';

const descriptors: CampusConfigKeyDescriptor[] = [
  {
    key: 'stage',
    label: '学段',
    required: true,
    reserved: true,
    type: 'SELECT',
  },
  {
    key: 'capacity',
    label: '容量',
    max: 100_000,
    min: 0,
    required: false,
    type: 'INT',
  },
  {
    key: 'enabled',
    label: '启用',
    required: false,
    type: 'BOOL',
  },
  {
    key: 'contactName',
    label: '联系人',
    maxLength: 64,
    required: false,
    type: 'TEXT',
  },
];

function apiError(code: number, data: unknown) {
  return { response: { data: { code, data, msg: '错误' } } };
}

describe('buildCampusConfigReviseValues', () => {
  it('未触碰的键不提交，稀疏值不会和 false、0 混淆', () => {
    const original: Record<string, CampusConfigValue> = { capacity: 0 };
    const draft = {
      capacity: 0,
      enabled: false,
      stage: 'PRIMARY',
    };

    expect(buildCampusConfigReviseValues(descriptors, original, draft)).toEqual(
      {
        enabled: false,
      },
    );
  });

  it('可选 TEXT 清空提交 null，reserved 键始终被过滤', () => {
    const original = { contactName: '张老师', stage: 'PRIMARY' };
    const draft = {
      contactName: '',
      stage: 'JUNIOR',
    };

    expect(buildCampusConfigReviseValues(descriptors, original, draft)).toEqual(
      {
        contactName: null,
      },
    );
  });

  it('可选键从缺失切到有值的空串会归一为 null，但不产生无意义提交', () => {
    expect(
      buildCampusConfigReviseValues(descriptors, {}, { contactName: '' }),
    ).toEqual({});
    expect(
      buildCampusConfigReviseValues(descriptors, {}, { contactName: '王老师' }),
    ).toEqual({ contactName: '王老师' });
  });

  it('未配置的 BOOL 设置为 false 会提交，已为 false 时不重复提交', () => {
    expect(
      buildCampusConfigReviseValues(descriptors, {}, { enabled: false }),
    ).toEqual({ enabled: false });
    expect(
      buildCampusConfigReviseValues(
        descriptors,
        { enabled: false },
        { enabled: false },
      ),
    ).toEqual({});
  });

  it('必填 INT 的 0 是有效变化', () => {
    const requiredCapacity: CampusConfigKeyDescriptor[] = [
      {
        key: 'capacity',
        label: '容量',
        required: true,
        type: 'INT',
      },
    ];
    expect(
      buildCampusConfigReviseValues(
        requiredCapacity,
        { capacity: 5 },
        {
          capacity: 0,
        },
      ),
    ).toEqual({ capacity: 0 });
  });
});

describe('extractCampusFieldErrors', () => {
  it('只提取 90001 下的非空字段错误', () => {
    expect(
      extractCampusFieldErrors(
        apiError(ErrorCode.PARAM_INVALID, {
          fieldErrors: {
            capacity: ' 超出范围 ',
            stage: '',
          },
        }),
      ),
    ).toEqual({ capacity: '超出范围' });
  });

  it('非 90001 或没有字段明细时返回 undefined', () => {
    expect(
      extractCampusFieldErrors(apiError(ErrorCode.ORG_NODE_NOT_FOUND, null)),
    ).toBeUndefined();
    expect(
      extractCampusFieldErrors(apiError(ErrorCode.PARAM_INVALID, null)),
    ).toBeUndefined();
  });
});

describe('校区业务错误码判定', () => {
  it('分别识别 20001 与 20010', () => {
    expect(isOrgNodeNotFoundError(apiError(20_001, null))).toBe(true);
    expect(isCampusStageRequiredError(apiError(20_010, null))).toBe(true);
    expect(isOrgNodeNotFoundError(apiError(20_010, null))).toBe(false);
  });
});
