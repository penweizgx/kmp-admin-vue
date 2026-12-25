import { computed } from 'vue';

import { useAccessStore } from '@vben/stores';

/**
 * 学生档案（enrollment）权限码唯一登记处（fail-closed：缺读码不发请求，写入口禁用 + tooltip）。
 * `enroll:student:read`、`enroll:roster:read`、`enroll:guardian:read` 三者隔离，不得合并替代。
 * 详见 docs/frontend/design-notes.md#access-enrollment
 */
export const ENROLLMENT_ACCESS_CODES = {
  manageAdmission: 'enroll:admission:manage',
  readAdmission: 'enroll:admission:read',
  /** 到期收口（55）：运维动作，与业务写码分开。 */
  expireMemberships: 'enroll:expire:run',
  /** 新增 / 更正 / 删除家长联系人（58 / 59 / 60）：三个动作共用一个码（后端亦如此）。 */
  manageGuardian: 'enroll:guardian:manage',
  /** 入班 / 调班 / 移出（49 / 50 / 51）：三个动作共用一个码（后端亦如此）。 */
  manageMembership: 'enroll:membership:manage',
  /** 学生建档 / 离校 / 档案更正（48 / 52 / 56）。 */
  manageStudent: 'enroll:student:manage',
  /** 按联系电话反查家长与学生（61）：**横向**能力，与下面的"单个孩子档案"刻意分开。 */
  readGuardian: 'enroll:guardian:read',
  /** 班级名册（53）：**"我班名册"**，与下面的"全校档案"刻意分开。 */
  readRoster: 'enroll:roster:read',
  /** 学生列表、班级历史与家长联系人清单（47 / 54 / 57）：**"全校学生档案"**。 */
  readStudent: 'enroll:student:read',
} as const;

/** 门控口径：`false` = fail-closed（缺码即不发请求 / 按钮禁用）。 */
export const ENROLLMENT_ACCESS_CONTROL = { failOpen: false } as const;

export type EnrollmentAccessCode =
  (typeof ENROLLMENT_ACCESS_CODES)[keyof typeof ENROLLMENT_ACCESS_CODES];

/** 纯判定入口，便于单测覆盖 fail-open / fail-closed 两种口径。 */
export function evaluateEnrollmentAccess(
  hasCode: boolean,
  failOpen: boolean = ENROLLMENT_ACCESS_CONTROL.failOpen,
): boolean {
  return failOpen || hasCode;
}

/**
 * 读取权限清单，并把"清单缺失"归一成空数组。
 *
 * 清单来源是 `/api/identity/me` 的 `authorities`（`store/auth.ts` → `accessStore.accessCodes`）。
 * 未登录、尚未下发、被持久化恢复成非数组时一律按"一个码都没有"处理：
 * **既不能因为读不到清单而放行，也不能因此抛错**——这正是 `failOpen: false` 的兜底语义。
 */
function toAccessCodes(source: unknown): string[] {
  return Array.isArray(source) ? (source as string[]) : [];
}

/**
 * 权限码 → 布尔。
 *
 * **不做菜单级过滤**：`accessMode` 为 `frontend`（按 `roles` 过滤 `meta.authority`，
 * 而 `/api/identity/me` 的 `roles` 恒为空数组）⇒ 路由仍静态注册、不加 `meta.authority`，
 * 否则整组菜单会被滤空。详见 `router/routes/modules/enrollment.ts` 头注。
 */
export function useEnrollmentAccess() {
  const accessStore = useAccessStore();

  const accessCodes = computed(() => toAccessCodes(accessStore.accessCodes));

  function granted(code: EnrollmentAccessCode): boolean {
    return evaluateEnrollmentAccess(accessCodes.value.includes(code));
  }

  /** 47 / 54：学生列表与学生班级历史能不能取数。 */
  const canReadStudent = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.readStudent),
  );
  /** 48 / 52 / 56：建档、离校、档案更正。 */
  const canManageStudent = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.manageStudent),
  );
  /** 49 / 50 / 51：入班、调班、移出。 */
  const canManageMembership = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.manageMembership),
  );
  /** 53：班级名册（班级维度，见文件头"不得合并"）。 */
  const canReadRoster = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.readRoster),
  );
  /** 55：到期收口。 */
  const canExpireMemberships = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.expireMemberships),
  );
  /** 58 / 59 / 60：家长联系人的新增、更正、删除。 */
  const canManageGuardian = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.manageGuardian),
  );
  /** 61：按联系电话反查（横向能力，见文件头"不得合并"）。 */
  const canReadGuardian = computed(() =>
    granted(ENROLLMENT_ACCESS_CODES.readGuardian),
  );

  return {
    accessCodes,
    canReadAdmission: computed(() =>
      granted(ENROLLMENT_ACCESS_CODES.readAdmission),
    ),
    canManageAdmission: computed(() =>
      granted(ENROLLMENT_ACCESS_CODES.manageAdmission),
    ),
    canExpireMemberships,
    canManageGuardian,
    canManageMembership,
    canManageStudent,
    canReadGuardian,
    canReadRoster,
    canReadStudent,
  };
}
