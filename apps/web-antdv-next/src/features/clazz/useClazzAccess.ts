import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

import { CAMPUS_ACCESS_CODES } from '#/features/campus/useCampusAccess';

/** 学期与班级权限统一声明；页面和表单只消费语义化布尔值，缺码即拒绝。 */
export const CLAZZ_ACCESS_CODES = {
  closeClazz: 'org:clazz:close',
  manageTerm: 'org:term:manage',
  openClazz: 'org:clazz:open',
  readClazz: 'org:clazz:read',
  readTerm: 'org:term:read',
  updateClazz: 'org:clazz:update',
} as const;

export const CLAZZ_ACCESS_CONTROL = {
  /** 拿不到权限码时的兜底口径：`false` = **拒绝**（fail-closed）。 */
  failOpen: false,
} as const;

export type ClazzAccessCode =
  (typeof CLAZZ_ACCESS_CODES)[keyof typeof CLAZZ_ACCESS_CODES];

/** 校区下拉（T5）的读权限码：`campus-select.vue` 直连 `GET /api/org/campuses`。 */
export const CLAZZ_CAMPUS_READ_CODE = CAMPUS_ACCESS_CODES.readCampus;

/** 班级视图侧的全部权限码：本文件登记的 6 个 + 引用来的校区读码。 */
export type ClazzViewAccessCode =
  | ClazzAccessCode
  | typeof CLAZZ_CAMPUS_READ_CODE;

/** 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。 */
export function evaluateClazzAccess(
  hasCode: boolean,
  failOpen: boolean = CLAZZ_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 读取权限清单，并把"清单缺失"归一成空数组。
 *
 * 清单来源是 `/api/identity/me` 的 `authorities`（`store/auth.ts` →
 * `accessStore.accessCodes`）。未登录、尚未下发、被持久化恢复成非数组时一律按
 * "一个码都没有"处理：**既不能因为读不到清单而放行，也不能因此抛错**——
 * 这正是 `failOpen: false` 的兜底语义。
 */
function toAccessCodes(source: unknown): string[] {
  return Array.isArray(source) ? (source as string[]) : [];
}

/**
 * 权限码 → 布尔。
 *
 * **不做菜单级过滤**：后端动态菜单未接入，且本仓库 `accessMode` 为 `frontend`
 * （按 `roles` 过滤 `meta.authority`，而 `/api/identity/me` 的 `roles` 恒为空数组）
 * ⇒ 路由仍静态注册、不加 `meta.authority`，否则整组菜单会被滤空。
 */
export function useClazzAccess() {
  const accessStore = useAccessStore();

  const accessCodes = computed(() => toAccessCodes(accessStore.accessCodes));

  function granted(code: ClazzViewAccessCode): boolean {
    return evaluateClazzAccess(accessCodes.value.includes(code));
  }

  const canReadTerm = computed(() => granted(CLAZZ_ACCESS_CODES.readTerm));
  const canManageTerm = computed(() => granted(CLAZZ_ACCESS_CODES.manageTerm));
  const canReadClazz = computed(() => granted(CLAZZ_ACCESS_CODES.readClazz));
  const canOpenClazz = computed(() => granted(CLAZZ_ACCESS_CODES.openClazz));
  const canUpdateClazz = computed(() =>
    granted(CLAZZ_ACCESS_CODES.updateClazz),
  );
  const canCloseClazz = computed(() => granted(CLAZZ_ACCESS_CODES.closeClazz));
  /** 校区下拉（T5）能不能取数：缺它时 `campus-select.vue` 不发请求。 */
  const canReadCampus = computed(() => granted(CLAZZ_CAMPUS_READ_CODE));

  return {
    accessCodes,
    canCloseClazz,
    canManageTerm,
    canOpenClazz,
    canReadCampus,
    canReadClazz,
    canReadTerm,
    canUpdateClazz,
  };
}
