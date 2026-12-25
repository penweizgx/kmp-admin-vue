import { computed, ref } from 'vue';

import { defineStore } from 'pinia';

export interface CampusChoice {
  campusId: string;
  name: string;
  stage: null | string;
}

export function needsCampus(url = '') {
  return (
    /^\/org\/campuses\/[^/]+\/(?:config|stage)(?:[/?]|$)/.test(url) ||
    /^\/(?:attendance|billing|enrollment|staffing|org\/(?:clazzes|academic-terms|calendar))(?:[/?]|$)/.test(
      url,
    )
  );
}

export const useCampusStore = defineStore('campus', () => {
  const choices = ref<CampusChoice[]>([]);
  const selected = ref('');
  const key = ref('');
  const loading = ref(false);
  const failed = ref(false);
  const switching = ref(false);
  const active = computed(() =>
    choices.value.find((c) => c.campusId === selected.value),
  );
  const campusId = computed(() => active.value?.campusId ?? '');
  const campusName = computed(() => active.value?.name ?? '');
  const stage = computed(() => active.value?.stage ?? '');
  let generation = 0;

  function $reset() {
    generation++;
    choices.value = [];
    selected.value = '';
    key.value = '';
    failed.value = loading.value = switching.value = false;
  }

  async function load(
    account: string,
    tenant: string,
    fetch: () => Promise<CampusChoice[]>,
    preferredCampusId?: string,
  ) {
    $reset();
    if (!account || !tenant) return;
    const run = generation;
    key.value = `kmp:campus:${account}:${tenant}`;
    loading.value = true;
    try {
      const rows = await fetch();
      if (run !== generation) return;
      const saved = sessionStorage.getItem(key.value);
      const preferred = preferredCampusId?.trim() ?? '';
      const preferredMatch = preferred
        ? rows.find((row) => row.campusId === preferred)?.campusId
        : undefined;
      choices.value = rows;
      selected.value =
        rows.length === 1
          ? (rows[0]?.campusId ?? '')
          : (preferredMatch ??
            rows.find((row) => row.campusId === saved)?.campusId ??
            '');
      if (preferredMatch) sessionStorage.setItem(key.value, preferredMatch);
      else if (!selected.value) sessionStorage.removeItem(key.value);
    } catch {
      if (run === generation) failed.value = true;
    } finally {
      if (run === generation) loading.value = false;
    }
  }

  async function choose(id: string, leave: () => Promise<boolean>) {
    if (
      switching.value ||
      id === campusId.value ||
      !choices.value.some((c) => c.campusId === id)
    )
      return;
    const run = generation;
    switching.value = true;
    try {
      if (!(await leave()) || generation !== run) return;
      sessionStorage.setItem(key.value, id);
      selected.value = id;
    } finally {
      if (generation === run) switching.value = false;
    }
  }

  return {
    $reset,
    campusId,
    campusName,
    choices,
    choose,
    failed,
    load,
    loading,
    stage,
    switching,
  };
});
