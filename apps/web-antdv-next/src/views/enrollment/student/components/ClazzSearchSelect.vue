<script setup lang="ts">
import type { ClazzView } from '#/api/clazz';

import { computed, onBeforeUnmount, ref, watch } from 'vue';

import { Select } from 'antdv-next';

import { listClazzesApi } from '#/api/clazz';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { useClazzAccess } from '#/features/clazz/useClazzAccess';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';
import { createDebouncedRunner } from '#/utils/async-request';

const props = defineProps<{ excludeClazzId?: string }>();
const model = defineModel<null | string>({ default: null });
const currentCampus = useCampusStore();
const access = useClazzAccess();
const request = useLatestRequest();
const rows = ref<ClazzView[]>([]);
const loading = ref(false);
const keyword = ref('');
const options = computed(() =>
  rows.value
    .filter((row) => row.clazzId !== props.excludeClazzId)
    .map((row) => ({
      label: [row.campusName, row.displayName].filter(Boolean).join(' · '),
      value: row.clazzId,
    })),
);

async function load() {
  if (!access.canReadClazz.value) return;
  loading.value = true;
  const query = keyword.value;
  await request.run(
    () =>
      listClazzesApi({
        campusId: currentCampus.campusId,
        keyword: query,
        page: 1,
        size: 20,
        status: 'ACTIVE',
      }),
    {
      onResult: (page) => {
        rows.value = page.items;
      },
      onError: () => {
        rows.value = [];
      },
      onSettled: () => {
        loading.value = false;
      },
    },
  );
}
const debounced = createDebouncedRunner(() => {
  void load();
});
function search(value: string) {
  const next = value.trim();
  if (next === keyword.value) return;
  request.invalidate();
  keyword.value = next;
  loading.value = true;
  debounced.schedule();
}
watch(
  access.canReadClazz,
  (allowed) => {
    debounced.cancel();
    request.invalidate();
    rows.value = [];
    loading.value = false;
    if (allowed) void load();
  },
  { flush: 'sync' },
);
onBeforeUnmount(debounced.cancel);
</script>

<template>
  <Select
    v-model:value="model"
    :disabled="!access.canReadClazz"
    :filter-option="false"
    :loading="loading"
    :options="options"
    :placeholder="$t('page.enrollment.membership.clazzSearchHint')"
    show-search
    @dropdown-visible-change="
      (open) => {
        if (open && !loading && rows.length === 0) {
          debounced.cancel();
          void load();
        }
      }
    "
    @search="search"
  />
</template>
