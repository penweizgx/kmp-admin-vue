/**
 * 校区页面纯逻辑。
 *
 * 本文件不依赖 Vue 与 HTTP 客户端，便于在根 Vitest 配置下直接加载；页面只负责
 * 把这里的结果接到表单与通知上。配置保存必须保持 T16 的偏量语义：
 * 未变化键不提交，可选键清空提交 `null`。
 */
import type {
  CampusConfigKeyDescriptor,
  CampusConfigValue,
} from '../../api/campus';

export type CampusConfigDraftValue = CampusConfigValue | null | undefined;

export type CampusConfigReviseValues = Record<string, CampusConfigValue | null>;

function hasOwn(object: object, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(object, key);
}

function normalizeDraftValue(
  descriptor: CampusConfigKeyDescriptor,
  value: CampusConfigDraftValue,
): CampusConfigValue | null | undefined {
  if (value === undefined) return undefined;
  if (typeof value === 'string') {
    if (value === '' && !descriptor.required) return null;
    return value;
  }
  return value;
}

/**
 * 计算 T16 的 `values` 偏量。
 *
 * - 缺失（`undefined`）表示未触碰，不提交；
 * - 可选 TEXT/SELECT 的空串归一为 `null`，与"清空一个已配置键"一致；
 * - BOOL 的 `false` 与 INT 的 `0` 都是真实值，不会和"未配置"混淆；
 * - `reserved` 键永远不进 T16，`stage` 必须走 T13。
 */
export function buildCampusConfigReviseValues(
  descriptors: readonly CampusConfigKeyDescriptor[],
  originalValues: Readonly<Record<string, CampusConfigValue>>,
  draftValues: Readonly<Record<string, CampusConfigDraftValue>>,
): CampusConfigReviseValues {
  const result: CampusConfigReviseValues = {};

  for (const descriptor of descriptors) {
    if (descriptor.reserved) continue;
    if (!hasOwn(draftValues, descriptor.key)) continue;

    const rawDraft = draftValues[descriptor.key];
    if (rawDraft === undefined) continue;

    const nextValue = normalizeDraftValue(descriptor, rawDraft);
    if (nextValue === undefined) continue;

    let baseline: CampusConfigValue | null | undefined;
    if (hasOwn(originalValues, descriptor.key)) {
      baseline = originalValues[descriptor.key];
    } else {
      baseline = descriptor.required ? undefined : null;
    }

    if (Object.is(baseline, nextValue)) continue;
    result[descriptor.key] = nextValue;
  }

  return result;
}

export {
  extractCampusFieldErrors,
  getCampusErrorCode,
  isCampusParamInvalidError,
  isCampusStageRequiredError,
  isOrgNodeNotFoundError,
} from './utils/form-errors';
