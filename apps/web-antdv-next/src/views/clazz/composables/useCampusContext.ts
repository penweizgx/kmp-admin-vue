import type { SchoolStage } from '#/api/constants/school-stage';

import { computed, reactive } from 'vue';

// 只依赖纯常量模块（不引 `#/api/clazz`，避免把请求栈拖进单测）
import { parseSchoolStage } from '#/api/constants/school-stage';

/**
 * 校区选项：**校区选择组件与页面之间的唯一交换格式**。
 *
 * `stage` 是年级域的唯一入口——没有它渲染不出年级下拉（也判断不了
 * 培训机构校区不能建升级制班级）。
 */
export interface CampusOption {
  campusId: string;
  /** 可回退 `name`。 */
  fullPath: null | string;
  name: string;
  /** 存量校区可能未设学段 ⇒ `null`（不用哨兵值）。 */
  stage: null | SchoolStage;
}

interface CampusContextState {
  campus: CampusOption | null;
  campusId: null | string;
  recentCampuses: CampusOption[];
}

const RECENT_CAMPUS_LIMIT = 5;
const contexts = reactive(new Map<string, CampusContextState>());

function getContext(scope: string): CampusContextState {
  let state = contexts.get(scope);
  if (!state) {
    state = reactive({
      campus: null,
      campusId: null,
      recentCampuses: [],
    });
    contexts.set(scope, state);
  }
  return state;
}

/**
 * 按 `scope` 隔离的"当前校区"上下文（同一 scope 内多个表单共享选择）。
 *
 * `scope` 是页面/表单的字符串标识（如 `clazz-term-create`）；不同 scope 互不影响。
 * 这里只保存"最近使用过的校区"，**校区列表本身由 `campus-select.vue` 从 T5 拉取**，
 * 不在本文件缓存，避免出现两份会漂移的数据。
 */
export function useCampusContext(scope = 'default') {
  const state = getContext(scope);

  const campusId = computed({
    get: () => state.campusId,
    set(value: null | string) {
      state.campusId = value;
      if (!value) state.campus = null;
    },
  });

  const campus = computed(() => state.campus);
  const stage = computed<null | SchoolStage>(() =>
    parseSchoolStage(state.campus?.stage ?? null),
  );
  const recentCampuses = computed(() => state.recentCampuses);

  function rememberCampus(option: CampusOption) {
    state.recentCampuses = [
      option,
      ...state.recentCampuses.filter(
        (item) => item.campusId !== option.campusId,
      ),
    ].slice(0, RECENT_CAMPUS_LIMIT);
    state.campusId = option.campusId;
    state.campus = option;
  }

  function clearCampus() {
    state.campusId = null;
    state.campus = null;
  }

  return {
    campus,
    campusId,
    clearCampus,
    recentCampuses,
    rememberCampus,
    stage,
  };
}
