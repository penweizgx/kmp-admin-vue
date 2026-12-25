import { ErrorCode, pickApiResponse } from '#/api/types';

/** 后端 `data.fieldErrors` 的规范化结果。 */
export type ClazzFieldErrors = Record<string, string>;

/** 后端字段名 → 表单字段名的映射。 */
export type ClazzFieldErrorAliases = Readonly<Record<string, string>>;

/** 只依赖表单实例上设置字段错误的能力，便于测试和隔离组件库类型。 */
export type ClazzForm = {
  setFields: (fields: ClazzFormFieldError[]) => void;
};

/** 单个表单字段错误。 */
export type ClazzFormFieldError = {
  errors: [string];
  name: string;
};

/**
 * 从统一返回体错误中提取 `90001 + data.fieldErrors`。
 *
 * 后端 DTO 字段名就是校验键；空字段、空文案和非对象载荷都不产生错误。
 */
export function extractFieldErrors(
  error: unknown,
): ClazzFieldErrors | undefined {
  const body = pickApiResponse(error);
  if (body?.code !== ErrorCode.PARAM_INVALID) return undefined;

  const data = body.data as null | { fieldErrors?: unknown };
  const fieldErrors = data?.fieldErrors;
  if (
    !fieldErrors ||
    typeof fieldErrors !== 'object' ||
    Array.isArray(fieldErrors)
  ) {
    return undefined;
  }

  const normalized: ClazzFieldErrors = {};
  for (const [field, text] of Object.entries(fieldErrors)) {
    if (typeof text === 'string' && text.trim()) {
      normalized[field] = text.trim();
    }
  }
  return Object.keys(normalized).length > 0 ? normalized : undefined;
}

/**
 * 将字段级错误映射到 Ant Design Vue 表单并高亮。
 *
 * 只处理调用方通过 aliases 显式声明的字段，避免把后端内部字段塞进无关表单。
 */
export function applyFieldErrors(
  form: ClazzForm | null | undefined,
  error: unknown,
  aliases: ClazzFieldErrorAliases,
): boolean {
  const fieldErrors = extractFieldErrors(error);
  if (!fieldErrors || !form) return false;

  const fields: ClazzFormFieldError[] = Object.entries(aliases).flatMap(
    ([backendField, formField]) => {
      const text = fieldErrors[backendField];
      return text ? [{ errors: [text], name: formField }] : [];
    },
  );
  if (fields.length === 0) return false;

  form.setFields(fields);
  return true;
}

/** 乐观锁冲突（`90009`）的 `data`；`aggregateId` / `currentVersion` 都是 **string**。 */
export interface ClazzVersionConflictData {
  aggregateId: null | string;
  currentVersion: null | string;
}

function isVersionConflictData(
  value: unknown,
): value is ClazzVersionConflictData {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Partial<ClazzVersionConflictData>;
  return (
    (typeof candidate.aggregateId === 'string' ||
      candidate.aggregateId === null) &&
    typeof candidate.currentVersion === 'string'
  );
}

/**
 * 从错误中提取 `90009` 的冲突明细。
 *
 * 拿到 `currentVersion` 后页面应更新本地版本基线并提示「刷新并重填」，
 * **不要**把它当成未知错误吞掉。
 */
export function extractVersionConflict(
  error: unknown,
): ClazzVersionConflictData | undefined {
  const body = pickApiResponse(error);
  if (body?.code !== ErrorCode.OPTIMISTIC_LOCK_CONFLICT) return undefined;
  return isVersionConflictData(body.data) ? body.data : undefined;
}

/**
 * 是否为 `90011`（写命令仍在处理中）。
 *
 * 处置口径：提示「上一次提交仍在处理，请稍后重试」，**保留原 `commandId`**——
 * 换新 id 会让同一次业务意图落两条事件。
 */
export function isIdempotencyConflict(error: unknown): boolean {
  return (
    pickApiResponse(error)?.code === ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT
  );
}

/**
 * 从「改被引用学期的 `year`/边界但没带 `confirmReinterpretHistory`」的 `90001` 中
 * 取出受影响班级数。
 *
 * ⚠️ 实测该字段在**错误载荷里是字符串**（`data.referencedByClazzCount: "1"`），
 * 而 T2 正常响应里是 number ⇒ 这里统一折算成 number 后交给确认框。
 * 取不到时返回 `undefined`，页面退化为"相关班级"表述（不编造数字）。
 */
export function extractReinterpretCount(error: unknown): number | undefined {
  const body = pickApiResponse(error);
  if (body?.code !== ErrorCode.PARAM_INVALID) return undefined;
  const data = body.data as null | { referencedByClazzCount?: unknown };
  const raw = data?.referencedByClazzCount;
  if (typeof raw === 'number' && Number.isFinite(raw)) return raw;
  if (typeof raw === 'string' && raw.trim() !== '') {
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? parsed : undefined;
  }
  return undefined;
}

/** 学期/班级写操作的失败文案；按业务码分支，**不直显后端 `msg`**。 */
export interface ClazzErrorMessages {
  /** 参数或规则校验未通过，且没有字段级明细时的兜底文案。 */
  paramInvalid?: string;
  /** `90009`：数据已被他人修改。 */
  versionConflict?: string;
  /** `90011`：上一次提交仍在处理中。 */
  idempotencyConflict?: string;
}

/**
 * 把写操作错误翻译成一句话提示。
 *
 * 返回 `undefined` 表示"本函数不认领这个错误"（例如已被字段级提示消费，或属框架层错误），
 * 由调用方按自己的兜底逻辑处理——**不吞错、不误报"无权限"**。
 */
export function describeClazzError(
  error: unknown,
  messages: ClazzErrorMessages = {},
): string | undefined {
  const body = pickApiResponse(error);
  if (!body) return undefined;

  if (body.code === ErrorCode.PARAM_INVALID) {
    return messages.paramInvalid;
  }
  if (body.code === ErrorCode.OPTIMISTIC_LOCK_CONFLICT) {
    return messages.versionConflict;
  }
  if (body.code === ErrorCode.COMMAND_IDEMPOTENCY_CONFLICT) {
    return messages.idempotencyConflict;
  }
  return undefined;
}
