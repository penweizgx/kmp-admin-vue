<script lang="ts" setup>
import type { VNodeChild } from 'vue';

import type { ClazzView } from '#/api/clazz';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { Button, Divider, Select, Spin } from 'antdv-next';

import { getClazzApi, listClazzesApi } from '#/api/clazz';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { createDebouncedRunner } from '#/utils/async-request';

import {
  buildClazzSelectOptions,
  filterClazzOption,
} from './clazz-select-logic';

defineOptions({ name: 'ClazzSelect' });

const props = withDefaults(
  defineProps<{
    /** 允许按需加载并查看已结班班级；写操作场景传 `false`。 */
    allowClosed?: boolean;
    /** 允许清空选择。 */
    allowClear?: boolean;
    /** 可选数据范围白名单（如考勤 CLAZZ 级授权集合）。 */
    allowedClazzIds?: readonly string[];
    ariaLabel?: string;
    /** 指定校区 ID；未传（`undefined`）时自动跟随当前工作区校区。 */
    campusId?: null | string;
    disabled?: boolean;
    /** 需要排除的班级 ID（如调班目标班排除原班）。 */
    excludeClazzId?: string;
    modelValue?: null | string;
    placeholder?: string;
    /** 下拉面板是否与选择框等宽；默认 `false` 以便完整展示分组标题和结班日期。 */
    popupMatchSelectWidth?: boolean | number;
    /** 是否在标签中附带校区名；未指定时仅在跨校区（无 `campusId`）时展示。 */
    showCampus?: boolean;
    /** 单页拉取上限（后端最大 200）。 */
    size?: number;
  }>(),
  {
    allowClosed: true,
    allowClear: true,
    allowedClazzIds: undefined,
    ariaLabel: undefined,
    campusId: undefined,
    disabled: false,
    excludeClazzId: undefined,
    modelValue: undefined,
    placeholder: undefined,
    popupMatchSelectWidth: false,
    showCampus: undefined,
    size: 200,
  },
);

const emit = defineEmits<{
  (event: 'change', value: string | undefined, clazz: ClazzView | null): void;
  (event: 'resolved', clazz: ClazzView | null): void;
  (
    event: 'statusChange',
    state: {
      activeCount: number;
      failed: boolean;
      loaded: boolean;
      loading: boolean;
    },
  ): void;
  (event: 'update:modelValue', value: string | undefined): void;
}>();

function RenderVNode(nodeProps: { node: unknown }): VNodeChild {
  return nodeProps.node as VNodeChild;
}

const campusStore = useCampusStore();
const access = useClazzAccess();
const activeRequest = useLatestRequest();
const closedRequest = useLatestRequest();
const remoteRequest = useLatestRequest();
const fallbackRequest = useLatestRequest();

const activeRows = ref<ClazzView[]>([]);
const activeTotal = ref(0);
const activeLoading = ref(false);
const activeLoaded = ref(false);
const activeFailed = ref(false);

const showClosed = ref(false);
const closedRows = ref<ClazzView[]>([]);
const closedTotal = ref(0);
const closedLoading = ref(false);
const closedLoaded = ref(false);
const closedFailed = ref(false);

const searchKeyword = ref('');
const remoteActiveRows = ref<ClazzView[]>([]);
const remoteClosedRows = ref<ClazzView[]>([]);
const remoteLoading = ref(false);

const fallbackClazz = ref<ClazzView | null>(null);

const effectiveCampusId = computed<string | undefined>(() => {
  if (props.campusId !== undefined) {
    return props.campusId && props.campusId.trim().length > 0
      ? props.campusId
      : undefined;
  }
  return campusStore.campusId || undefined;
});

const effectiveShowCampus = computed<boolean>(() =>
  props.showCampus === undefined ? !effectiveCampusId.value : props.showCampus,
);

const normalizedValue = computed<string | undefined>(() => {
  if (typeof props.modelValue !== 'string') return undefined;
  const trimmed = props.modelValue.trim();
  return trimmed.length > 0 ? trimmed : undefined;
});

const needsRemoteSearch = computed<boolean>(
  () =>
    activeTotal.value > props.size ||
    (showClosed.value && closedTotal.value > props.size),
);

const isRemoteActive = computed<boolean>(
  () => needsRemoteSearch.value && searchKeyword.value.length > 0,
);

const displayedActiveRows = computed<ClazzView[]>(() =>
  isRemoteActive.value ? remoteActiveRows.value : activeRows.value,
);

const displayedClosedRows = computed<ClazzView[]>(() =>
  isRemoteActive.value ? remoteClosedRows.value : closedRows.value,
);

const selectLoading = computed<boolean>(
  () => activeLoading.value || closedLoading.value || remoteLoading.value,
);

const options = computed(() =>
  buildClazzSelectOptions({
    activeClazzes: displayedActiveRows.value,
    allowedClazzIds: props.allowedClazzIds,
    closedClazzes: displayedClosedRows.value,
    excludeClazzId: props.excludeClazzId,
    fallbackClazz: fallbackClazz.value,
    labels: {
      activeGroup: $t('page.clazzSelect.activeGroup'),
      closedGroupMonth: (year, month) =>
        $t('page.clazzSelect.closedGroupMonth', { month, year }),
      closedGroupUnknown: $t('page.clazzSelect.closedGroupUnknown'),
      closedTag: $t('page.clazzSelect.closedTag'),
    },
    showCampus: effectiveShowCampus.value,
    showClosed: props.allowClosed && showClosed.value,
  }),
);

const truncatedCount = computed<number>(() => {
  if (isRemoteActive.value) return 0;
  if (showClosed.value && closedTotal.value > props.size) {
    return props.size;
  }
  if (activeTotal.value > props.size) {
    return props.size;
  }
  return 0;
});

function emitStatus() {
  emit('statusChange', {
    activeCount: activeRows.value.length,
    failed: activeFailed.value,
    loaded: activeLoaded.value,
    loading: activeLoading.value,
  });
}

function findLoadedClazz(clazzId: string | undefined): ClazzView | null {
  if (!clazzId) return null;
  return (
    activeRows.value.find((row) => row.clazzId === clazzId) ??
    closedRows.value.find((row) => row.clazzId === clazzId) ??
    remoteActiveRows.value.find((row) => row.clazzId === clazzId) ??
    remoteClosedRows.value.find((row) => row.clazzId === clazzId) ??
    (fallbackClazz.value?.clazzId === clazzId ? fallbackClazz.value : null)
  );
}

function parseTotal(total: string): number {
  const num = Number(total);
  return Number.isFinite(num) ? num : 0;
}

async function loadActive() {
  if (!access.canReadClazz.value) return;
  activeLoading.value = true;
  activeFailed.value = false;
  emitStatus();
  const campusId = effectiveCampusId.value;
  await activeRequest.run(
    () =>
      listClazzesApi({
        campusId,
        page: 1,
        size: props.size,
        status: 'ACTIVE',
      }),
    {
      onError: () => {
        activeRows.value = [];
        activeTotal.value = 0;
        activeFailed.value = true;
      },
      onResult: (page) => {
        activeRows.value = page.items;
        activeTotal.value = parseTotal(page.total);
        activeLoaded.value = true;
        if (normalizedValue.value) {
          const hit = findLoadedClazz(normalizedValue.value);
          if (hit) emit('resolved', hit);
        }
      },
      onSettled: () => {
        activeLoading.value = false;
        emitStatus();
      },
    },
  );
}

async function loadClosed() {
  if (!access.canReadClazz.value || !props.allowClosed) return;
  closedLoading.value = true;
  closedFailed.value = false;
  const campusId = effectiveCampusId.value;
  await closedRequest.run(
    () =>
      listClazzesApi({
        campusId,
        page: 1,
        size: props.size,
        sort: ['closedDate,desc', 'id,desc'],
        status: 'CLOSED',
      }),
    {
      onError: () => {
        closedRows.value = [];
        closedTotal.value = 0;
        closedFailed.value = true;
      },
      onResult: (page) => {
        closedRows.value = page.items;
        closedTotal.value = parseTotal(page.total);
        closedLoaded.value = true;
        if (normalizedValue.value) {
          const hit = findLoadedClazz(normalizedValue.value);
          if (hit) emit('resolved', hit);
        }
      },
      onSettled: () => {
        closedLoading.value = false;
      },
    },
  );
}

async function loadRemoteSearch() {
  if (!access.canReadClazz.value || !searchKeyword.value) return;
  remoteLoading.value = true;
  const campusId = effectiveCampusId.value;
  const keyword = searchKeyword.value;
  const includeClosed = props.allowClosed && showClosed.value;
  await remoteRequest.run(
    async () => {
      const [activePage, closedPage] = await Promise.all([
        listClazzesApi({
          campusId,
          keyword,
          page: 1,
          size: props.size,
          status: 'ACTIVE',
        }),
        includeClosed
          ? listClazzesApi({
              campusId,
              keyword,
              page: 1,
              size: props.size,
              sort: ['closedDate,desc', 'id,desc'],
              status: 'CLOSED',
            })
          : Promise.resolve(null),
      ]);
      return { activePage, closedPage };
    },
    {
      onError: () => {
        remoteActiveRows.value = [];
        remoteClosedRows.value = [];
      },
      onResult: ({ activePage, closedPage }) => {
        remoteActiveRows.value = activePage.items;
        remoteClosedRows.value = closedPage?.items ?? [];
      },
      onSettled: () => {
        remoteLoading.value = false;
      },
    },
  );
}

const debouncedRemoteSearch = createDebouncedRunner(() => {
  void loadRemoteSearch();
}, 250);

async function resolveFallback(clazzId: string | undefined) {
  fallbackRequest.invalidate();
  if (!clazzId || !access.canReadClazz.value) {
    fallbackClazz.value = null;
    if (!clazzId) emit('resolved', null);
    return;
  }
  const existing = findLoadedClazz(clazzId);
  if (existing) {
    emit('resolved', existing);
    return;
  }
  await fallbackRequest.run(() => getClazzApi(clazzId), {
    onError: () => {
      fallbackClazz.value = null;
    },
    onResult: (detail) => {
      fallbackClazz.value = detail;
      emit('resolved', detail);
    },
  });
}

function resetAndReload() {
  debouncedRemoteSearch.cancel();
  activeRequest.invalidate();
  closedRequest.invalidate();
  remoteRequest.invalidate();

  activeRows.value = [];
  activeTotal.value = 0;
  activeLoaded.value = false;
  activeFailed.value = false;
  activeLoading.value = false;

  showClosed.value = false;
  closedRows.value = [];
  closedTotal.value = 0;
  closedLoaded.value = false;
  closedFailed.value = false;
  closedLoading.value = false;

  searchKeyword.value = '';
  remoteActiveRows.value = [];
  remoteClosedRows.value = [];
  remoteLoading.value = false;

  fallbackClazz.value = null;
  emitStatus();

  if (access.canReadClazz.value) {
    void loadActive();
    if (normalizedValue.value) {
      void resolveFallback(normalizedValue.value);
    }
  }
}

function toggleClosed() {
  if (!props.allowClosed) return;
  showClosed.value = !showClosed.value;
  if (showClosed.value && !closedLoaded.value && !closedLoading.value) {
    void loadClosed();
  }
  if (isRemoteActive.value) {
    void loadRemoteSearch();
  }
}

function handleSearch(value: string) {
  const next = value.trim();
  searchKeyword.value = next;
  debouncedRemoteSearch.cancel();
  remoteRequest.invalidate();
  if (!needsRemoteSearch.value || !next) {
    remoteActiveRows.value = [];
    remoteClosedRows.value = [];
    remoteLoading.value = false;
    return;
  }
  remoteLoading.value = true;
  debouncedRemoteSearch.schedule();
}

function handleChange(value: unknown) {
  const next =
    typeof value === 'string' && value.trim().length > 0
      ? value.trim()
      : undefined;
  const resolved = findLoadedClazz(next);
  emit('update:modelValue', next);
  emit('change', next, resolved);
  emit('resolved', resolved);
}

function handleOpenChange(open: boolean) {
  if (
    open &&
    access.canReadClazz.value &&
    !activeLoaded.value &&
    !activeLoading.value
  ) {
    void loadActive();
  }
  if (!open && searchKeyword.value) {
    searchKeyword.value = '';
    debouncedRemoteSearch.cancel();
    remoteRequest.invalidate();
    remoteActiveRows.value = [];
    remoteClosedRows.value = [];
    remoteLoading.value = false;
  }
}

watch(
  [effectiveCampusId, () => access.canReadClazz.value, () => props.size],
  () => {
    resetAndReload();
  },
  { immediate: true },
);

watch(normalizedValue, (next) => {
  if (!next) {
    fallbackClazz.value = null;
    emit('resolved', null);
    return;
  }
  const hit = findLoadedClazz(next);
  if (hit) {
    emit('resolved', hit);
  } else if (access.canReadClazz.value) {
    void resolveFallback(next);
  }
});

watch(
  () => props.allowClosed,
  (allowed) => {
    if (!allowed) {
      showClosed.value = false;
    }
  },
);

onBeforeUnmount(() => {
  debouncedRemoteSearch.cancel();
  activeRequest.invalidate();
  closedRequest.invalidate();
  remoteRequest.invalidate();
  fallbackRequest.invalidate();
});

defineExpose({
  reload: resetAndReload,
});
</script>

<template>
  <Select
    :allow-clear="allowClear"
    :aria-label="ariaLabel"
    :disabled="disabled || !access.canReadClazz.value"
    :filter-option="needsRemoteSearch ? false : filterClazzOption"
    :loading="selectLoading"
    :options="options"
    :placeholder="placeholder ?? $t('page.clazzSelect.placeholder')"
    :popup-match-select-width="popupMatchSelectWidth"
    :value="normalizedValue"
    show-search
    @change="handleChange"
    @open-change="handleOpenChange"
    @search="handleSearch"
  >
    <template v-if="allowClosed || truncatedCount > 0" #popupRender="menu">
      <div>
        <RenderVNode :node="menu" />
        <div
          v-if="allowClosed || truncatedCount > 0"
          class="bg-popover"
          @mousedown.prevent
        >
          <Divider class="!my-1" />
          <div
            v-if="truncatedCount > 0"
            class="text-muted-foreground px-3 py-1 text-xs"
          >
            {{ $t('page.clazzSelect.moreHint', { shown: truncatedCount }) }}
          </div>
          <div
            v-if="allowClosed"
            class="flex items-center justify-between gap-2 px-2 py-1"
          >
            <Button
              size="small"
              type="link"
              class="!px-1"
              :loading="closedLoading"
              @click="toggleClosed"
            >
              {{
                showClosed
                  ? $t('page.clazzSelect.hideClosed')
                  : $t('page.clazzSelect.showClosed')
              }}
            </Button>
            <span
              v-if="showClosed && closedLoading"
              class="text-muted-foreground flex items-center gap-1 text-xs"
            >
              <Spin size="small" />
              {{ $t('page.clazzSelect.loadingClosed') }}
            </span>
            <span
              v-else-if="showClosed && closedFailed"
              class="text-destructive flex items-center gap-1 text-xs"
            >
              {{ $t('page.clazzSelect.closedLoadFailed') }}
              <Button
                size="small"
                type="link"
                class="!h-auto !p-0 text-xs"
                @click="loadClosed"
              >
                {{ $t('page.clazzSelect.retry') }}
              </Button>
            </span>
            <span
              v-else-if="showClosed && closedLoaded && closedRows.length === 0"
              class="text-muted-foreground text-xs"
            >
              {{ $t('page.clazzSelect.noClosedClazzes') }}
            </span>
          </div>
        </div>
      </div>
    </template>
  </Select>
</template>
