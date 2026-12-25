/**
 * 角色模板 / 角色的**纯逻辑**（无组件、无请求依赖，可直接用例化）
 *
 * 契约依据：`kmp3/docs/API.md` §5.7「角色的三态与"有效权限码"」（2026-10-03 新增，S2）
 * 与 `bounded-contexts/identity-access/.../api/RoleController.kt` 的响应形状
 * （2026-10-04 用 8081 临时实例实测核对，见 `docs/role-template/PLAN.md` §契约核对）。
 *
 * ## 三态是本模型的核心概念，界面必须一眼可辨
 *
 * | `resourceOrigin` | 中文标签 | 有效权限码来自 |
 * |---|---|---|
 * | `TEMPLATE_REF` | 引用自总控模板 | **模板当前的码集合**（每次请求现算） |
 * | `TEMPLATE_CUSTOMIZED` | 已本地定制 | 租户本地的 `localResourceCodes` |
 * | `LOCAL` | 自建角色 | 租户本地的 `localResourceCodes` |
 *
 * ⚠️ **最容易踩的一处**（`API.md` §5.7 原文点名）：引用态角色的权限**不落库**，
 * 因此 `localResourceCodes` 通常是空集；**判断"这个角色有哪些权限"永远只看
 * `effectiveResourceCodes`**。但实测发现 MC1 迁移出来的引用态角色仍**保留**一份历史本地码
 * （回滚依据，`Role.migrateToTemplate` 刻意不删），所以本模块**不做**
 * "引用态 ⇒ 本地码必为空"的假设：本地码非空时按「历史快照、不参与鉴权」表述，
 * 空时才说「本地无快照」——两种情况都不误导用户。
 */
import { ErrorCode, pickApiResponse } from './types';

// ── 枚举（与后端读模型同名的字面量联合）──────────────────────────────────────

/** 角色权限码的来源态（后端 `RoleResourceOrigin`，三个取值一一对应三种状态）。 */
export type RoleResourceOrigin =
  | 'LOCAL'
  | 'TEMPLATE_CUSTOMIZED'
  | 'TEMPLATE_REF';

/** 角色启停（后端 `RoleStatus`）。 */
export type RoleStatus = 'ACTIVE' | 'RETIRED';

/** 模板在架状态（后端 `RoleTemplateStatus`）。 */
export type RoleTemplateStatus = 'ACTIVE' | 'RETIRED';

/** 模板码集合形态（后端 `RoleTemplateCodeSetKind`）。 */
export type RoleTemplateCodeSetKind = 'ALL_TENANT_CODES' | 'EXPLICIT';

/** 模板码集合来源（后端 `RoleTemplateCodeSetSource`）。 */
export type RoleTemplateCodeSetSource =
  | 'ALL_TENANT_CODES_FROM_CATALOG'
  | 'DECLARED';

/** 有效码来源（后端 `RoleAuthoritySource`）。 */
export type RoleAuthoritySource =
  | 'EMPTY_TEMPLATE_MISSING'
  | 'LOCAL'
  | 'RETIRED'
  | 'TEMPLATE_ALL_TENANT_CODES'
  | 'TEMPLATE_DECLARED';

/** 本租户对某模板的采用情况（后端 `RoleTemplateAdoption`）。 */
export type RoleTemplateAdoption =
  | 'ADOPTED_CUSTOMIZED'
  | 'ADOPTED_REF'
  | 'NOT_ADOPTED';

// ── 来源状态 → 中文标签 ─────────────────────────────────────────────────────

/** 三种来源状态的中文标签（列表与详情共用，页面上是同一个概念就必须是同一句话）。 */
export const ROLE_ORIGIN_LABELS: Readonly<Record<RoleResourceOrigin, string>> =
  {
    LOCAL: '自建角色',
    TEMPLATE_CUSTOMIZED: '已本地定制',
    TEMPLATE_REF: '引用自总控模板',
  };

/** 来源状态的一句话解释（详情面板里解释"权限从哪来"）。 */
export const ROLE_ORIGIN_DESCRIPTIONS: Readonly<
  Record<RoleResourceOrigin, string>
> = {
  LOCAL: '本租户自己建的角色：权限完全由本租户维护，与总控模板无关。',
  TEMPLATE_CUSTOMIZED:
    '曾采用总控模板，但本租户改过它的权限：权限取自租户本地清单，此后不再跟随模板变化。',
  TEMPLATE_REF:
    '采用总控模板建成：不保存权限快照，有效权限每次请求从模板当前码集合现算——目录新增权限码会自动生效，租户不需要做任何事。',
};

/** 标签颜色：引用态与定制态必须一眼可辨（本模型的核心概念）。 */
export const ROLE_ORIGIN_TAG_COLORS: Readonly<
  Record<RoleResourceOrigin, string>
> = {
  LOCAL: 'default',
  TEMPLATE_CUSTOMIZED: 'orange',
  TEMPLATE_REF: 'blue',
};

/** 未知取值的兜底标签（后端新增状态时**不静默显示空白**）。 */
export const UNKNOWN_ROLE_ORIGIN_LABEL = '未知来源状态';

/** 来源状态 → 中文标签；取不到或后端新增了取值时回落到兜底文案。 */
export function resolveRoleOriginLabel(
  origin: null | string | undefined,
): string {
  if (origin && origin in ROLE_ORIGIN_LABELS) {
    return ROLE_ORIGIN_LABELS[origin as RoleResourceOrigin];
  }
  return UNKNOWN_ROLE_ORIGIN_LABEL;
}

/** 来源状态 → 一句话解释。 */
export function resolveRoleOriginDescription(
  origin: null | string | undefined,
): string {
  if (origin && origin in ROLE_ORIGIN_DESCRIPTIONS) {
    return ROLE_ORIGIN_DESCRIPTIONS[origin as RoleResourceOrigin];
  }
  return '后端返回了本页还不认识的来源状态，请升级前端或联系平台侧。';
}

/** 来源状态 → 标签颜色。 */
export function resolveRoleOriginTagColor(
  origin: null | string | undefined,
): string {
  if (origin && origin in ROLE_ORIGIN_TAG_COLORS) {
    return ROLE_ORIGIN_TAG_COLORS[origin as RoleResourceOrigin];
  }
  return 'red';
}

/** 是否引用态（跟随模板）。 */
export function isTemplateReferenced(
  origin: null | string | undefined,
): boolean {
  return origin === 'TEMPLATE_REF';
}

/** 是否带模板引用（引用态或定制态）——两者都有"模板"这个概念，自建态没有。 */
export function hasTemplateReference(
  origin: null | string | undefined,
): boolean {
  return origin === 'TEMPLATE_REF' || origin === 'TEMPLATE_CUSTOMIZED';
}

/** 角色状态 → 中文标签。 */
export function resolveRoleStatusLabel(
  status: null | string | undefined,
): string {
  if (status === 'ACTIVE') return '在用';
  if (status === 'RETIRED') return '已退役';
  return '未知状态';
}

/** 模板在架状态 → 中文标签。 */
export function resolveTemplateStatusLabel(
  status: null | string | undefined,
): string {
  if (status === 'ACTIVE') return '在架';
  if (status === 'RETIRED') return '已退役';
  return '未知状态';
}

// ── 采用情况 → 按钮态 ───────────────────────────────────────────────────────

/** 采用按钮的事实来源（只取判定需要的字段，便于用例构造）。 */
export interface AdoptActionFacts {
  adoption: null | string | undefined;
  adoptable: boolean;
  adoptBlockedReason?: null | string;
  templateRetired: boolean;
}

/** 采用按钮的判定结果。 */
export interface AdoptActionState {
  /** 是否置灰。 */
  disabled: boolean;
  /** 按钮文案（已采用时直接写清是哪种采用）。 */
  text: string;
  /**
   * 置灰原因。**优先原样使用后端的 `adoptBlockedReason`**——
   * "为什么不能采用"的权威解释在后端，前端自己编一句只会与后端不一致。
   */
  reason?: string;
}

/** 「采用」按钮文案常量。 */
export const ADOPT_BUTTON_TEXT = {
  adopt: '采用',
  adoptedCustomized: '已采用（已本地定制）',
  adoptedRef: '已采用（引用态）',
} as const;

/**
 * `adoption` → 采用按钮态。
 *
 * ⚠️ **判据是 `adoption`，不是 `adoptable`**：后端对"已采用"的模板仍然返回
 * `adoptable = true`（重复采用是**幂等命中**，会返回既有角色而不是报错），
 * 这是有意的语义。界面因此**不要求后端改语义**，自己按 `adoption` 置灰——
 * 让用户点一个"什么都没发生"的按钮是坏体验，但也不能因此让按钮看起来不可用
 * 却又不解释原因。
 */
export function evaluateAdoptAction(facts: AdoptActionFacts): AdoptActionState {
  if (facts.adoption === 'ADOPTED_REF') {
    return {
      disabled: true,
      reason:
        '本租户已按该模板建了角色（引用态）：重复采用是幂等命中，只会返回既有角色',
      text: ADOPT_BUTTON_TEXT.adoptedRef,
    };
  }
  if (facts.adoption === 'ADOPTED_CUSTOMIZED') {
    return {
      disabled: true,
      reason:
        '本租户已按该模板建了角色且改过权限（定制态）：重复采用是幂等命中，只会返回既有角色',
      text: ADOPT_BUTTON_TEXT.adoptedCustomized,
    };
  }
  if (facts.templateRetired) {
    return {
      disabled: true,
      reason:
        facts.adoptBlockedReason?.trim() ||
        '该模板已退役，不能再采用（已引用的租户不受影响）',
      text: ADOPT_BUTTON_TEXT.adopt,
    };
  }
  if (!facts.adoptable) {
    return {
      disabled: true,
      reason: facts.adoptBlockedReason?.trim() || '当前不可采用',
      text: ADOPT_BUTTON_TEXT.adopt,
    };
  }
  return { disabled: false, text: ADOPT_BUTTON_TEXT.adopt };
}

/** 采用情况 → 中文标签（模板清单里也要能一眼看出用在没在用）。 */
export function resolveAdoptionLabel(
  adoption: null | string | undefined,
): string {
  if (adoption === 'ADOPTED_REF') return '已采用（跟随模板）';
  if (adoption === 'ADOPTED_CUSTOMIZED') return '已采用（已本地定制）';
  if (adoption === 'NOT_ADOPTED') return '未采用';
  return '未知采用情况';
}

// ── 角色操作按钮可用性 ──────────────────────────────────────────────────────

/** 操作可用性判定需要的事实（全部来自 `GET /api/identity/roles` 的一行）。 */
export interface RoleActionFacts {
  status: null | string | undefined;
  builtin: boolean;
  /** 是否允许定制（由模板决定；三类教师角色为 false）。 */
  customizable: boolean;
  resourceOrigin: null | string | undefined;
  templateMissing: boolean;
  templateCode?: null | string;
}

/** 单个操作的可用性。 */
export interface RoleActionDecision {
  allowed: boolean;
  /** 不允许时的原因（页面用 Tooltip / disabled 提示展示，不静默置灰）。 */
  reason?: string;
}

/** 角色的四个操作的可用性。 */
export interface RoleActionState {
  /** 改权限（`resources/change`）。 */
  changeResources: RoleActionDecision;
  /** 恢复为总控默认（`template/restore`）。 */
  restoreTemplate: RoleActionDecision;
  /** 退役（`retire`）。 */
  retire: RoleActionDecision;
  /** 重启（`revive`）。 */
  revive: RoleActionDecision;
}

/**
 * 角色操作 → 可用性 + 原因。
 *
 * 每条判定都对应后端聚合里的一个 `requireInvariant`（`Role.kt`，2026-10-04 S2/S3），
 * 前端只是把"点了必然被拒"的按钮提前置灰并说明原因；**后端仍是权威**，
 * 置灰不到的失败（例如"仍有生效授予数"——前端拿不到这个事实）一律按后端返回的原因展示。
 *
 * | 操作 | 后端前置 |
 * |---|---|
 * | 改权限 | `status = ACTIVE` ∧ `customizable` ∧（引用态需 `confirmDetachFromTemplate`） |
 * | 恢复默认 | 带模板引用 ∧ **定制态** ∧ `status = ACTIVE` ∧ 模板行存在（fail-closed） |
 * | 退役 | `!builtin` ∧ `status = ACTIVE` ∧ **生效授予数为 0**（前端无法预判，靠后端） |
 * | 重启 | `status = RETIRED` |
 */
export function evaluateRoleActions(facts: RoleActionFacts): RoleActionState {
  const active = facts.status === 'ACTIVE';
  const retired = facts.status === 'RETIRED';
  const customized = facts.resourceOrigin === 'TEMPLATE_CUSTOMIZED';

  const changeResources: RoleActionDecision = (() => {
    if (!active) {
      return {
        allowed: false,
        reason: '已退役的角色不可变更权限：先重启再改',
      };
    }
    if (!facts.customizable) {
      return {
        allowed: false,
        reason:
          '该角色不可定制（customizable = false）：它的权限来自模板声明，任何路径都改不了它的权限码',
      };
    }
    if (facts.templateMissing) {
      return {
        allowed: false,
        reason:
          '引用的模板已不存在：后端会 fail-closed 拒绝这次定制（拿不到保留码就无法判定会不会自锁）',
      };
    }
    return { allowed: true };
  })();

  const restoreTemplate: RoleActionDecision = (() => {
    if (!hasTemplateReference(facts.resourceOrigin)) {
      return {
        allowed: false,
        reason: '自建角色没有「总控默认」可回：请直接修改它的权限码',
      };
    }
    if (!customized) {
      return {
        allowed: false,
        reason: facts.templateCode
          ? `该角色已是引用态（仍在跟随模板 ${facts.templateCode}），未发生变化`
          : '该角色已是引用态（仍在跟随模板），未发生变化',
      };
    }
    if (!active) {
      return {
        allowed: false,
        reason: '已退役的角色不可恢复为模板默认（先重启）',
      };
    }
    if (facts.templateMissing) {
      return {
        allowed: false,
        reason:
          '引用的模板已不存在：恢复成引用态会让有效权限变成永远解析不出来的空集，后端会拒绝',
      };
    }
    return { allowed: true };
  })();

  const retire: RoleActionDecision = (() => {
    if (facts.builtin) {
      return {
        allowed: false,
        reason: '内置角色不可退役（保护"最后一个能发权限的角色"）',
      };
    }
    if (!active) {
      return { allowed: false, reason: '该角色已退役' };
    }
    return { allowed: true };
  })();

  const revive: RoleActionDecision = retired
    ? { allowed: true }
    : { allowed: false, reason: '该角色未退役' };

  return { changeResources, restoreTemplate, retire, revive };
}

// ── 有效权限 / 本地权限的说明 ────────────────────────────────────────────────

/** 权限说明需要的事实。 */
export interface RolePermissionFacts {
  resourceOrigin: null | string | undefined;
  status: null | string | undefined;
  templateCode?: null | string;
  templateStatus?: null | string;
  templateMissing: boolean;
  effectiveResourceCodes: string[];
  localResourceCodes: string[];
  effectiveCodeSource?: null | string;
  effectiveCodeSourceNote?: null | string;
  retiredNote?: null | string;
}

/** 详情面板顶部要显著展示的告警。 */
export interface RolePermissionAlert {
  type: 'error' | 'info' | 'warning';
  title: string;
  description: string;
}

/** 权限说明的完整结果。 */
export interface RolePermissionExplanation {
  /** 顶部告警（引用态说明 / 定制态说明 / fail-closed 告警 / 退役提示）。 */
  alert: RolePermissionAlert;
  /** 有效权限的说明（含后端下发的来源文案）。 */
  effectiveSummary: string;
  /** 本地权限码的说明；引用态下必须写清"不参与鉴权"。 */
  localSummary: string;
  /** 有效权限为空时的原因——**不能静默显示空列表**。 */
  emptyReason?: string;
}

/** 模板行缺失（fail-closed）时的告警标题。 */
export const TEMPLATE_MISSING_TITLE = '该角色引用的总控模板已不存在';

/**
 * 把"权限从哪来、现在算不算数"翻译成界面文案。
 *
 * 三种状态的呈现口径（`API.md` §5.7 的"界面必须展示什么"一列）：
 *
 * - **引用态**：广告知"权限跟随总控模板、随目录变化自动生效"，并同时给出有效权限与本地事实；
 * - **定制态**：广告知"改动不会被模板变化覆盖"，差异单独展示；
 * - **自建态**：只讲本地清单；
 * - **例外优先**：`templateMissing`（fail-closed，权限解析为空）与已退役**压过**上述三种，
 *   因为它们改变了"这份有效权限算不算数"这件事本身。
 */
export function explainRolePermissions(
  facts: RolePermissionFacts,
): RolePermissionExplanation {
  const effectiveCount = facts.effectiveResourceCodes.length;
  const localCount = facts.localResourceCodes.length;
  const origin = facts.resourceOrigin;
  const referenced = isTemplateReferenced(origin);

  const effectiveSummary = [
    facts.effectiveCodeSourceNote ||
      resolveEffectiveCodeSourceLabel(facts.effectiveCodeSource),
    `共 ${effectiveCount} 项`,
  ]
    .filter(Boolean)
    .join('，');

  const localSummary = (() => {
    if (referenced) {
      if (localCount === 0) {
        return '本地无权限快照（0 项）：引用态角色的权限不落库，鉴权时现取模板的码集合。';
      }
      // 实测：MC1 迁移产生的引用态角色仍保留本地码（回滚依据，刻意不删）。
      return `本地仍保留一份历史快照（${localCount} 项），不参与鉴权，仅作回滚依据；当前生效的仍是上面的有效权限。`;
    }
    return `本地权限码 ${localCount} 项：当前生效的就是这一套。`;
  })();

  const emptyReason = (() => {
    if (effectiveCount > 0) return undefined;
    if (facts.templateMissing) {
      return '该角色引用的模板行已不存在，权限按 fail-closed 解析为空集——所有依赖它的授权当前都拿不到权限码。';
    }
    if (facts.status === 'RETIRED') {
      return '该角色已退役：退役角色不参与权限解析，有效权限恒为空。';
    }
    return '该角色当前没有任何有效权限码。';
  })();

  const alert = (() => {
    if (facts.templateMissing) {
      return {
        type: 'error' as const,
        title: TEMPLATE_MISSING_TITLE,
        description: `角色引用的模板 ${
          facts.templateCode ?? '（未回显标识）'
        } 查不到：后端按 fail-closed 处理，这个角色当前解析出的权限是空集。请让总控侧恢复该模板，或把它改成自建角色并显式配置权限码。`,
      };
    }
    if (facts.status === 'RETIRED') {
      return {
        type: 'warning' as const,
        title: '该角色已退役',
        description:
          facts.retiredNote?.trim() ||
          '退役角色不参与权限解析（有效权限恒为空）。重启不会恢复已撤销的授予关系——误退役的正确恢复路径是"重启角色 + 重新授予"。',
      };
    }
    if (referenced) {
      return {
        type: 'info' as const,
        title: '权限跟随总控模板，随目录变化自动生效',
        description: `有效权限每次请求从模板 ${
          facts.templateCode ?? ''
        } 的当前码集合现算：总控或资源目录新增权限码后，本角色会自动获得，租户不需要做任何事。改权限会让它脱离模板（转为定制态），此后不再自动获得新增权限码。`.replace(
          '模板  ',
          '模板 ',
        ),
      };
    }
    if (origin === 'TEMPLATE_CUSTOMIZED') {
      return {
        type: 'warning' as const,
        title: '已本地定制：权限不再跟随总控模板',
        description:
          '权限取自租户本地清单，模板变化不会覆盖这些改动（新增的权限码也不会自动到达）。需要回到跟随状态时用「恢复为总控默认」。',
      };
    }
    return {
      type: 'info' as const,
      title: '自建角色',
      description:
        '本租户自己建的角色，权限完全由本地清单决定，与总控模板无关。',
    };
  })();

  return { alert, effectiveSummary, emptyReason, localSummary };
}

/** 有效码来源 → 兜底文案（后端没给 `effectiveCodeSourceNote` 时才用到）。 */
export function resolveEffectiveCodeSourceLabel(
  source: null | string | undefined,
): string {
  switch (source) {
    case 'EMPTY_TEMPLATE_MISSING': {
      return '模板缺失，权限解析为空（fail-closed）';
    }
    case 'LOCAL': {
      return '租户本地权限码';
    }
    case 'RETIRED': {
      return '角色已退役，不产生权限';
    }
    case 'TEMPLATE_ALL_TENANT_CODES': {
      return '跟随模板：全部租户层码（随目录变化）';
    }
    case 'TEMPLATE_DECLARED': {
      return '跟随模板：模板声明的固定清单';
    }
    default: {
      return '权限码来源未知';
    }
  }
}

// ── 模板差异 ────────────────────────────────────────────────────────────────

/** 与模板的差异（后端 `RoleResourceDiff`；`empty` 是 Kotlin 的计算属性，会一起下发）。 */
export interface RoleResourceDiff {
  added: string[];
  removed: string[];
  empty?: boolean;
}

/** 差异展示所需的最小结构。 */
export function normalizeTemplateDiff(
  diff: null | Partial<RoleResourceDiff> | undefined,
): RoleResourceDiff {
  return {
    added: [...(diff?.added ?? [])],
    removed: [...(diff?.removed ?? [])],
  };
}

/** 差异是否为空（两个方向都为空）。 */
export function isTemplateDiffEmpty(
  diff: null | Partial<RoleResourceDiff> | undefined,
): boolean {
  const normalized = normalizeTemplateDiff(diff);
  return normalized.added.length === 0 && normalized.removed.length === 0;
}

/** 差异的一句话说明（定制态的面板顶部展示）。 */
export function describeTemplateDiff(
  diff: null | Partial<RoleResourceDiff> | undefined,
): string {
  const normalized = normalizeTemplateDiff(diff);
  if (normalized.added.length === 0 && normalized.removed.length === 0) {
    return '与模板当前码集合一致（没有多、也没有少）。';
  }
  const parts: string[] = [];
  if (normalized.added.length > 0) {
    parts.push(`比模板多 ${normalized.added.length} 个码`);
  }
  if (normalized.removed.length > 0) {
    parts.push(`比模板少 ${normalized.removed.length} 个码`);
  }
  return `${parts.join('、')}。这些改动不会被模板变化覆盖。`;
}

// ── 错误码 → 用户提示文案 ───────────────────────────────────────────────────

/** 角色写操作的错误分类（页面据此决定"提示"还是"刷新"还是"跳登录"）。 */
export type RoleErrorKind =
  | 'denied'
  | 'notFound'
  | 'param'
  | 'state'
  | 'templateMissing'
  | 'unknown';

/** 角色操作的失败描述。 */
export interface RoleActionError {
  /** 后端业务码；取不到时为 `undefined`（网络层/网关）。 */
  code?: number;
  kind: RoleErrorKind;
  /** 给用户看的一句话。 */
  message: string;
  /** 后端原始 `msg`（排障用，`90008` 时它**就是**那句可读原因）。 */
  rawMessage?: string;
}

/**
 * 错误码 → 固定文案。
 *
 * 只对**需要给出比后端 `msg` 更明确动作指引**的码写死文案；其余回落到后端 `msg`
 * （与 `./types` 的 `resolveErrorMessage` 同一口径）。
 */
export const ROLE_ERROR_MESSAGES: Readonly<Record<number, string>> = {
  [ErrorCode.ROLE_NOT_FOUND]:
    '角色不存在或已被删除：列表可能已过期，请刷新后重试',
  [ErrorCode.ROLE_CODE_ALREADY_EXISTS]:
    '本租户已有同名 code 的角色（来源不同）：一个 code 不能指向两个角色，采用被拒绝',
  [ErrorCode.ROLE_TEMPLATE_NOT_FOUND]:
    '角色模板不存在：这是平台侧数据/登记问题（模板可能被误删或登记失败），不是选错了角色',
  [ErrorCode.PERMISSION_CODE_UNKNOWN]: '有权限码不在资源目录内，请重新勾选',
  [ErrorCode.PERMISSION_TIER_MISMATCH]:
    '平台层权限码不能绑定给租户角色，请去掉它',
  [ErrorCode.ACCESS_DENIED]: '无权限：该操作需要 identity:role:manage 权限码',
  [ErrorCode.PARAM_INVALID]:
    '提交内容不合法：请检查权限码清单（至少一项，且都在资源目录内）',
};

/** 错误码 → 分类。 */
const ROLE_ERROR_KINDS: Readonly<Record<number, RoleErrorKind>> = {
  [ErrorCode.ACCESS_DENIED]: 'denied',
  [ErrorCode.ROLE_NOT_FOUND]: 'notFound',
  [ErrorCode.ROLE_CODE_ALREADY_EXISTS]: 'notFound',
  [ErrorCode.ROLE_TEMPLATE_NOT_FOUND]: 'templateMissing',
  [ErrorCode.PERMISSION_CODE_UNKNOWN]: 'param',
  [ErrorCode.PERMISSION_TIER_MISMATCH]: 'param',
  [ErrorCode.PARAM_INVALID]: 'param',
  [ErrorCode.INVARIANT_VIOLATED]: 'state',
};

/**
 * 把角色操作的失败翻译成用户能懂的一句话。
 *
 * ## 为什么 `90008` 必须**原样展示后端 `msg`**
 *
 * 后端的四条状态守卫（内置不可退役 / 仍有生效授予 / 保留码不可移除 / 已是引用态…）
 * 全部落在 `90008 INVARIANT_VIOLATED` 这一个码上，**具体原因只存在于 `msg` 里**
 * （`Role.retire` / `Role.changeResources` / `Role.restoreToTemplate`）。
 * 要求"按业务 code 处理、不解析 msg"是为了**不要拿 msg 当分支判据**——这里是按 code 分支
 * （`90008` → `state`），只是把 msg 当作**要展示的原因**，两者并不冲突：
 * 前端自己编一句"操作失败"才是真的把原因吞掉了。
 */
export function describeRoleActionError(error: unknown): RoleActionError {
  const body = pickApiResponse(error);
  const code = body?.code;
  const raw = body?.msg?.trim() || undefined;

  if (code === undefined) {
    return {
      kind: 'unknown',
      message: '网络异常或后端无响应，请稍后重试',
    };
  }

  const kind = ROLE_ERROR_KINDS[code] ?? 'unknown';

  // `90008`：具体原因只在 msg 里，原样展示；给不出时退回一句通用说明。
  if (code === ErrorCode.INVARIANT_VIOLATED) {
    return {
      code,
      kind,
      message:
        raw ||
        '业务规则不满足：当前数据状态不允许这个操作（请刷新后确认角色状态与授予情况）',
      rawMessage: raw,
    };
  }

  const mapped = ROLE_ERROR_MESSAGES[code];
  return {
    code,
    kind,
    message: mapped || raw || `请求失败（业务码 ${code}）`,
    rawMessage: raw,
  };
}

/** 采用模板的结果 → 给用户的一句话（幂等命中必须说清"没有新建"）。 */
export function describeAdoptResult(
  adopted: boolean,
  roleCode: string,
): string {
  return adopted
    ? `已采用模板：创建引用态角色 ${roleCode}`
    : `${roleCode} 已存在（同一模板的幂等命中），本次没有新建角色`;
}

// ── 权限勾选项（编辑本地码时的清单）─────────────────────────────────────────

/** 可绑定权限码的来源目录（`GET /api/permission-resources` 的一个节点）。 */
export interface PermissionCatalogNode {
  permissionCode?: null | string;
  code: string;
  name: string;
  tier?: null | string;
  children?: PermissionCatalogNode[];
}

/** 角色响应里的有效码展示信息（后端 `ResourceDisplay` 的最小子集）。 */
export interface PermissionDisplayLike {
  permissionCode: string;
  nodeName: string;
  groupName: null | string;
  missingInCatalog: boolean;
}

/** 权限勾选项。 */
export interface PermissionOption {
  /** 权限码（勾选值）。 */
  value: string;
  /** 展示名（节点名；查不到时回落为权限码本身）。 */
  label: string;
  /** 分组名（顶层节点名），用于分组渲染。 */
  group: string;
  /** 该码在资源目录里查不到（已退役 / 未登记）——界面必须标出来。 */
  missingInCatalog: boolean;
}

/** 目录里查不到的码归到这个分组，避免它们混进正常分组让人以为可用。 */
export const UNKNOWN_CODE_GROUP = '不在资源目录内';

/** 目录节点里没有分组名时的兜底分组。 */
export const UNGROUPED_CODE_GROUP = '其它';

/**
 * 把「资源目录」+「角色响应里的有效码」+「当前勾选」合并成勾选清单。
 *
 * 三条必须守住的规则：
 *
 * 1. **只收租户层码**（`tier = TENANT`）：平台层码绑给租户角色会被后端
 *    `10015 PERMISSION_TIER_MISMATCH` 拒掉，列出来只会让用户白勾一次。
 * 2. **角色已有的码一个都不能丢**：目录里查不到的码（已退役 / 未登记）**照样列出来**
 *    并标 `missingInCatalog`——否则用户一进编辑页就会"看不见"某个码，
 *    全量替换语义下这等于静默把权限删掉。
 * 3. **输出顺序稳定**：按分组、展示名、码排序，方便用例断言与用户定位。
 */
export function buildPermissionOptions(input: {
  catalog: PermissionCatalogNode[];
  rolePermissions: PermissionDisplayLike[];
  selected: string[];
}): PermissionOption[] {
  const byCode = new Map<string, PermissionOption>();

  /**
   * `groupName` = **最顶层祖先节点的名字**，与后端 `ResourceDisplay.groupName` 同口径
   * （实测：`identity:role:read` 的 `nodeName` 是「角色管理」、`groupName` 是「身份与访问」）。
   * 用节点自己的名字当分组会让每个码各成一组的假象。
   */
  const walk = (nodes: PermissionCatalogNode[], groupName?: string): void => {
    for (const node of nodes) {
      const name = node.name?.trim() || '';
      const group = groupName ?? (name || UNGROUPED_CODE_GROUP);
      const code = node.permissionCode?.trim();
      // 目录里的可绑定码就是租户层的那些；`tier` 缺省按租户层处理（老节点没下发 tier）
      const tenantTier = !node.tier || node.tier === 'TENANT';
      if (code && tenantTier && !byCode.has(code)) {
        byCode.set(code, {
          group,
          label: name || code,
          missingInCatalog: false,
          value: code,
        });
      }
      if (node.children?.length) walk(node.children, group);
    }
  };
  walk(input.catalog);

  const remember = (display: PermissionDisplayLike): void => {
    const code = display.permissionCode?.trim();
    if (!code) return;
    const existing = byCode.get(code);
    if (existing) {
      existing.missingInCatalog ||= display.missingInCatalog;
      return;
    }
    byCode.set(code, {
      group: display.missingInCatalog
        ? UNKNOWN_CODE_GROUP
        : display.groupName?.trim() || UNGROUPED_CODE_GROUP,
      label: display.nodeName?.trim() || code,
      missingInCatalog: display.missingInCatalog,
      value: code,
    });
  };

  for (const display of input.rolePermissions) remember(display);

  // 勾选里出现但两边都没有的码：同样不能丢（全量替换语义下丢了就是删权限）
  for (const raw of input.selected) {
    const code = raw?.trim();
    if (!code || byCode.has(code)) continue;
    byCode.set(code, {
      group: UNKNOWN_CODE_GROUP,
      label: code,
      missingInCatalog: true,
      value: code,
    });
  }

  return [...byCode.values()].toSorted(
    (a, b) =>
      a.group.localeCompare(b.group, 'zh-Hans-CN') ||
      a.label.localeCompare(b.label, 'zh-Hans-CN') ||
      a.value.localeCompare(b.value),
  );
}

/** 勾选清单 → 按分组聚合（antdv 的 `CheckboxGroup` 分组渲染用）。 */
export function groupPermissionOptions(
  options: PermissionOption[],
): Array<{ group: string; options: PermissionOption[] }> {
  const groups = new Map<string, PermissionOption[]>();
  for (const option of options) {
    const list = groups.get(option.group) ?? [];
    list.push(option);
    groups.set(option.group, list);
  }
  return [...groups.entries()]
    .map(([group, list]) => ({ group, options: list }))
    .toSorted((a, b) => a.group.localeCompare(b.group, 'zh-Hans-CN'));
}
