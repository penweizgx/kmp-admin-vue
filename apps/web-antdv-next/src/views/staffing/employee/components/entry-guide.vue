<script setup lang="ts">
import type { EmployeeView } from '#/api/employee';
import type { RoleView } from '#/api/role';

import { computed, shallowRef, watch } from 'vue';

import { listRolesApi } from '#/api/role';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

const props = defineProps<{ employee: EmployeeView }>();
const { canReadRoleCatalog } = useEmployeeAccess();
const roles = shallowRef<RoleView[]>();
const loading = shallowRef(false);
watch(
  [() => props.employee, canReadRoleCatalog],
  async ([employee, canRead], _, onCleanup) => {
    let current = true;
    onCleanup(() => {
      current = false;
    });
    roles.value = undefined;
    loading.value = false;
    if (!canRead || employee.explicitRoleCodes.length === 0) return;
    loading.value = true;
    try {
      const result = await listRolesApi();
      if (current) roles.value = result;
    } catch {
      if (current) roles.value = undefined;
    } finally {
      if (current) loading.value = false;
    }
  },
  { immediate: true },
);
const roleSummary = computed(() => {
  const codes = props.employee.explicitRoleCodes;
  if (codes.length === 0) return $t('entry.noGrant');
  if (loading.value) return $t('entry.loading');
  return codes
    .map((code) => {
      const role = roles.value?.find((r) => r.roleCode === code);
      let state = 'unknown';
      if (role?.status === 'ACTIVE') state = 'active';
      if (role?.status === 'RETIRED') state = 'retired';
      return `${role?.name || code} · ${$t(`entry.${state}`)}`;
    })
    .join(' / ');
});
const entries = computed(() => {
  const e = props.employee;
  const count = e.teachings.filter((t) => t.isOpen).length;
  return [
    { key: 'profile', text: e.name },
    { key: 'unit', text: e.unitName || e.unitId },
    {
      key: 'account',
      text: $t(e.accountId ? 'entry.linked' : 'entry.unlinked'),
    },
    { key: 'roles', text: roleSummary.value },
    {
      key: 'teaching',
      text: count ? $t('entry.open', { count }) : $t('entry.none'),
    },
  ];
});
function locate(key: string) {
  const target = document.querySelector<HTMLElement>(`#staff-${key}`);
  target?.focus({ preventScroll: true });
  target?.scrollIntoView({ block: 'start' });
}
</script>
<template>
  <nav
    class="mb-4 rounded-lg border bg-card p-4"
    :aria-label="$t('entry.title')"
  >
    <h2 class="mb-3 text-base font-semibold">{{ $t('entry.title') }}</h2>
    <div class="grid grid-cols-3 gap-2 xl:grid-cols-5">
      <button
        v-for="(step, i) in entries"
        :key="step.key"
        type="button"
        class="min-w-0 rounded-md bg-muted/50 p-3 text-left hover:bg-accent focus-visible:outline-primary"
        @click="locate(step.key)"
      >
        <span class="font-medium text-primary">{{ i + 1 }} · {{ $t(`entry.${step.key}`) }}</span>
        <span class="mt-1 block break-all text-sm">{{ step.text }}</span>
      </button>
    </div>
    <p class="mt-3 text-sm text-muted-foreground">{{ $t('entry.hint') }}</p>
  </nav>
</template>
