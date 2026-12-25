/**
 * 学段（`stage`）与年级域常量（前端本地同源，**无字典接口**）。
 *
 * 年级是**学制常识**而不是租户可配置的数据，因此不落库、没有年级维护页，也没有字典端点；
 * 前端按所选校区的 `stage` **本地渲染**年级下拉，后端始终做权威校验（`20011`）。
 * 本文件与后端 `_contracts/vo/SchoolStage.kt` / `GradeLevel.kt` 同源维护（漂移风险见 PLAN S12）。
 *
 * 两条容易踩的口径：
 * - `ordinal` 是**该学段年级域内的绝对序号**，高中从 **4** 起算（与"中学六年制"对齐），
 *   因此 `ordinal` **跨学段并不唯一**（`P1` 与 `J1` 都是 1），`code` 才是唯一键。
 * - `TRAINING`（培训机构）**没有年级域**：`gradeLevel` 是自由文本、可空，且该学段
 *   **不得建升级制班级**（没有年级域就没有升级轴）。
 */

/** 学段取值（枚举名即传输值与落库值）。 */
export const SCHOOL_STAGES = [
  'KINDERGARTEN',
  'PRIMARY',
  'JUNIOR',
  'SENIOR',
  'TRAINING',
] as const;

export type SchoolStage = (typeof SCHOOL_STAGES)[number];

/** 年级域的成员。 */
export interface GradeLevelOption {
  /** 稳定编码，落库与 API 传输都用它（如 `K2`）。 */
  code: string;
  /** 展示名（如「小班」）；仅用于展示，不落库。 */
  displayName: string;
  /** 学段年级域内的绝对序号，升级步进只依赖它。 */
  ordinal: number;
}

/** 幼儿园：托班 → 大班。 */
const KINDERGARTEN_GRADES: readonly GradeLevelOption[] = [
  { code: 'K1', displayName: '托班', ordinal: 1 },
  { code: 'K2', displayName: '小班', ordinal: 2 },
  { code: 'K3', displayName: '中班', ordinal: 3 },
  { code: 'K4', displayName: '大班', ordinal: 4 },
];

/** 小学：一年级 → 六年级。 */
const PRIMARY_GRADES: readonly GradeLevelOption[] = [
  { code: 'P1', displayName: '一年级', ordinal: 1 },
  { code: 'P2', displayName: '二年级', ordinal: 2 },
  { code: 'P3', displayName: '三年级', ordinal: 3 },
  { code: 'P4', displayName: '四年级', ordinal: 4 },
  { code: 'P5', displayName: '五年级', ordinal: 5 },
  { code: 'P6', displayName: '六年级', ordinal: 6 },
];

/** 初中：初一 → 初三。 */
const JUNIOR_GRADES: readonly GradeLevelOption[] = [
  { code: 'J1', displayName: '初一', ordinal: 1 },
  { code: 'J2', displayName: '初二', ordinal: 2 },
  { code: 'J3', displayName: '初三', ordinal: 3 },
];

/** 高中：高一 → 高三（序号 4~6，与中学六年制对齐）。 */
const SENIOR_GRADES: readonly GradeLevelOption[] = [
  { code: 'S4', displayName: '高一', ordinal: 4 },
  { code: 'S5', displayName: '高二', ordinal: 5 },
  { code: 'S6', displayName: '高三', ordinal: 6 },
];

/** 各学段的年级域；`TRAINING` 为空集合（培训机构不分年级）。 */
export const GRADE_LEVELS_BY_STAGE: Readonly<
  Record<SchoolStage, readonly GradeLevelOption[]>
> = {
  JUNIOR: JUNIOR_GRADES,
  KINDERGARTEN: KINDERGARTEN_GRADES,
  PRIMARY: PRIMARY_GRADES,
  SENIOR: SENIOR_GRADES,
  TRAINING: [],
};

/** 学校类学段（有年级域）；`TRAINING` 不在其中。 */
export const SCHOOL_STAGES_WITH_GRADE_DOMAIN: readonly SchoolStage[] = [
  'JUNIOR',
  'KINDERGARTEN',
  'PRIMARY',
  'SENIOR',
];

/** 学段展示名。 */
export const SCHOOL_STAGE_LABELS: Readonly<Record<SchoolStage, string>> = {
  JUNIOR: '初中',
  KINDERGARTEN: '幼儿园',
  PRIMARY: '小学',
  SENIOR: '高中',
  TRAINING: '培训机构',
};

const STAGE_SET: ReadonlySet<string> = new Set<string>(SCHOOL_STAGES);

/** 宽容解析学段（忽略大小写与空白）；未知值返回 `null`，不猜。 */
export function parseSchoolStage(
  value: null | string | undefined,
): null | SchoolStage {
  if (typeof value !== 'string') return null;
  const normalized = value.trim().toUpperCase();
  return STAGE_SET.has(normalized) ? (normalized as SchoolStage) : null;
}

/** 未知/缺失学段一律空数组：没有学段就渲染不出年级，也不该猜。 */
export function gradeLevelsForStage(
  stage: null | string | undefined,
): readonly GradeLevelOption[] {
  const parsed = parseSchoolStage(stage);
  return parsed ? GRADE_LEVELS_BY_STAGE[parsed] : [];
}

/** 该学段是否有年级域；`TRAINING` 为 `false`。 */
export function stageHasGradeDomain(stage: null | string | undefined): boolean {
  const parsed = parseSchoolStage(stage);
  return parsed ? GRADE_LEVELS_BY_STAGE[parsed].length > 0 : false;
}

/** 该学段是否允许建升级制班级（培训机构一律不可选）。 */
export function stageAllowsPromotion(
  stage: null | string | undefined,
): boolean {
  return stageHasGradeDomain(stage);
}

/** 年级下拉选项（本地渲染，不发请求）。 */
export function gradeLevelOptions(
  stage: null | string | undefined,
): { label: string; value: string }[] {
  return gradeLevelsForStage(stage).map((item) => ({
    label: item.displayName,
    value: item.code,
  }));
}

/** 按 `code` 在该学段年级域内取年级；不属于该学段（或不存在）时返回 `null`。 */
export function findGradeLevel(
  stage: null | string | undefined,
  code: null | string | undefined,
): GradeLevelOption | null {
  if (typeof code !== 'string') return null;
  const normalized = code.trim().toUpperCase();
  if (!normalized) return null;
  return (
    gradeLevelsForStage(stage).find((item) => item.code === normalized) ?? null
  );
}

/** 年级展示名；不在该学段域内时回退原 code（培训机构自由文本即走这条）。 */
export function gradeLevelName(
  stage: null | string | undefined,
  code: null | string | undefined,
): string {
  if (typeof code !== 'string' || !code.trim()) return '—';
  return findGradeLevel(stage, code)?.displayName ?? code;
}

/**
 * 该学段年级域内的年级名词表。
 *
 * 用途：升级制班级的 `name` **不得含年级词**（如「中班·太阳班」里再写"中班"），
 * 前端先用本地词表拦截，拦不住的交后端 `90001` 兜底。
 */
export function gradeNameWordsForStage(
  stage: null | string | undefined,
): string[] {
  return gradeLevelsForStage(stage).map((item) => item.displayName);
}

/** `name` 命中的年级词（空数组 = 未命中）。 */
export function findGradeWordsInName(
  stage: null | string | undefined,
  name: null | string | undefined,
): string[] {
  if (typeof name !== 'string' || !name.trim()) return [];
  return gradeNameWordsForStage(stage).filter((word) => name.includes(word));
}
