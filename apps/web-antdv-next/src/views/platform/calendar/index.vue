<script lang="ts" setup>
import type { NationalCalendarYear } from '#/api/calendar-types';

import { computed, nextTick, onScopeDispose, ref, watch } from 'vue';

import { useAccessStore, useUserStore } from '@vben/stores';

import { Alert, Button, DateYearPicker } from 'antdv-next';

import { KmpPageHeader, KmpStatusPill } from '#/ui2/components';

import {
  confirmNationalCalendarPublication,
  getNationalCalendarYear,
  previewNationalCalendarPublication,
} from '#/api/calendar';
import { $t } from '#/locales';
import { createLatestRequest } from '#/utils/async-request';

import {
  chinaCalendarYear,
  describeNationalCalendarError,
  isCalendarYear,
  isPublishedDraft,
  NATIONAL_CALENDAR_PERMISSIONS,
  publicationResultMustBeChecked,
  publishNationalDraft,
} from './national-calendar';
import NationalCalendarAudit from './national-calendar-audit.vue';
import NationalCalendarDraftDrawer from './NationalCalendarDraftDrawer.vue';
import NationalCalendarYearGrid from './NationalCalendarYearGrid.vue';

type PublicationNotice =
  | 'closed'
  | 'forbidden'
  | 'request'
  | 'review'
  | 'success'
  | 'uncertain';

const access = useAccessStore();
const user = useUserStore();
const account = computed(() => user.userInfo?.userId);

const canRead = computed(() =>
  Boolean(
    account.value &&
    access.accessToken &&
    access.platformAccessCodes?.includes(NATIONAL_CALENDAR_PERMISSIONS.read),
  ),
);
const canImport = computed(() =>
  access.platformAccessCodes?.includes(NATIONAL_CALENDAR_PERMISSIONS.import),
);
const canPublish = computed(() =>
  access.platformAccessCodes?.includes(NATIONAL_CALENDAR_PERMISSIONS.publish),
);

const request = createLatestRequest();
const year = ref(chinaCalendarYear());
const calendar = ref<NationalCalendarYear>();
const loading = ref(false);
const loadFailed = ref<'forbidden' | 'request'>();
const saved = ref(false);
const editorOpen = ref(false);
const editorUnavailable = ref<'closed' | 'forbidden'>();
const auditOpen = ref(false);
const auditRefresh = ref(0);
const publishing = ref(false);
const publicationForbidden = ref(false);
const publicationNotice = ref<PublicationNotice>();
const uncertainDraft = ref<string>();
let scope = 0;
let editTrigger: HTMLElement | undefined;

const controlsLocked = computed(() => publishing.value || editorOpen.value);
const canEdit = computed(
  () =>
    calendar.value?.canMaintain && canImport.value && !editorUnavailable.value,
);
const showPublish = computed(
  () =>
    calendar.value?.state === 'DRAFT' &&
    calendar.value.canMaintain &&
    canPublish.value &&
    !publicationForbidden.value,
);
const publishDisabled = computed(
  () =>
    !calendar.value?.revision ||
    editorOpen.value ||
    loading.value ||
    !!loadFailed.value ||
    !!uncertainDraft.value,
);
const draftHint = computed(() => {
  const current = calendar.value;
  if (!current) return undefined;
  if (current.state === 'UNIMPORTED') return 'unimported';
  if (current.state === 'PUBLISHED')
    return current.days.length === 0 ? 'publishedEmpty' : undefined;
  if (current.publishedRevision) {
    return current.days.length === 0 ? 'replaceWithEmpty' : 'draftPending';
  }
  return current.days.length === 0 ? 'firstDraftEmpty' : 'firstDraft';
});

function acceptYear(value: NationalCalendarYear) {
  calendar.value = value;
  if (!uncertainDraft.value) return;
  // 核对正式修订，即使年度在确认后已生成下一份草稿，也能识别本次发布。
  if (isPublishedDraft(value, uncertainDraft.value)) {
    publicationNotice.value = 'success';
    auditRefresh.value += 1;
  } else {
    publicationNotice.value = 'review';
  }
  uncertainDraft.value = undefined;
}

function readYear(target: number, preserve = false) {
  loading.value = true;
  loadFailed.value = undefined;
  if (!preserve) {
    year.value = target;
    calendar.value = undefined;
    saved.value = false;
    auditOpen.value = false;
    editorUnavailable.value = undefined;
    publicationNotice.value = undefined;
    uncertainDraft.value = undefined;
  }
  return request.run(() => getNationalCalendarYear(target), {
    onError: (error) => {
      const problem = describeNationalCalendarError(error);
      loadFailed.value = problem.kind === 'forbidden' ? 'forbidden' : 'request';
      if (loadFailed.value === 'forbidden') {
        calendar.value = undefined;
        auditOpen.value = false;
      }
    },
    onResult: acceptYear,
    onSettled: () => (loading.value = false),
  });
}

function changeYear(value: string | string[]) {
  if (
    !canRead.value ||
    controlsLocked.value ||
    typeof value !== 'string' ||
    !/^\d{4}$/.test(value)
  )
    return;
  const target = Number(value);
  if (!isCalendarYear(target) || target === year.value) return;
  void readYear(target);
}

function openEditor(event: MouseEvent) {
  if (!canEdit.value || publishing.value || loading.value || loadFailed.value)
    return;
  editTrigger = event.currentTarget as HTMLElement;
  saved.value = false;
  editorOpen.value = true;
}

function restoreEditorFocus() {
  const target = editTrigger;
  editTrigger = undefined;
  if (target?.isConnected) target.focus({ preventScroll: true });
  else
    document
      .querySelector<HTMLElement>('#national-calendar-year')
      ?.focus({ preventScroll: true });
}

function onDraftSaved(value: NationalCalendarYear) {
  calendar.value = value;
  editorOpen.value = false;
  saved.value = true;
  publicationNotice.value = undefined;
  auditRefresh.value += 1;
}

function onDraftUnavailable(reason: 'closed' | 'forbidden') {
  editorUnavailable.value = reason;
  editorOpen.value = false;
  if (reason === 'closed' && calendar.value) {
    calendar.value = { ...calendar.value, canMaintain: false };
  }
  void readYear(year.value, true);
}

function retryRead() {
  if (canRead.value && !controlsLocked.value) void readYear(year.value, true);
}

async function publishYear() {
  const current = calendar.value;
  if (
    !current?.revision ||
    !showPublish.value ||
    publishDisabled.value ||
    publishing.value
  )
    return;
  const { revision, year: target } = current;
  const started = scope;
  const owner = account.value;
  const isCurrent = () =>
    scope === started &&
    account.value === owner &&
    year.value === target &&
    canRead.value;

  publishing.value = true;
  saved.value = false;
  publicationNotice.value = undefined;
  try {
    const outcome = await publishNationalDraft({
      canConfirm: () =>
        isCurrent() &&
        !!showPublish.value &&
        calendar.value?.revision === revision,
      confirm: confirmNationalCalendarPublication,
      preview: previewNationalCalendarPublication,
      revision,
      year: target,
    });
    if (!isCurrent() || outcome.kind === 'cancelled') return;

    if (
      outcome.kind === 'published' &&
      outcome.receipt.year === target &&
      outcome.receipt.state === 'PUBLISHED'
    ) {
      const receipt = outcome.receipt;
      calendar.value = {
        ...current,
        publishedAt: receipt.publishedAt,
        publishedRevision: receipt.revision,
        revision: receipt.revision,
        state: 'PUBLISHED',
      };
      publicationNotice.value = 'success';
      auditRefresh.value += 1;
      await readYear(target, true);
      void nextTick(() =>
        document
          .querySelector<HTMLElement>('#national-calendar-status')
          ?.focus({ preventScroll: true }),
      );
      return;
    }

    if (
      outcome.kind === 'published' ||
      (outcome.kind === 'failed' &&
        outcome.confirming &&
        publicationResultMustBeChecked(outcome.error))
    ) {
      uncertainDraft.value = revision;
      publicationNotice.value = 'uncertain';
      await readYear(target, true);
      return;
    }

    const problem =
      outcome.kind === 'stale'
        ? 'preview'
        : describeNationalCalendarError(outcome.error).kind;
    if (
      problem === 'closed' ||
      problem === 'forbidden' ||
      problem === 'preview' ||
      problem === 'revision'
    ) {
      publicationNotice.value =
        problem === 'closed' || problem === 'forbidden' ? problem : 'review';
      if (problem === 'closed')
        calendar.value = { ...current, canMaintain: false };
      if (problem === 'forbidden') publicationForbidden.value = true;
      await readYear(target, true);
    } else {
      publicationNotice.value = 'request';
    }
  } finally {
    if (isCurrent()) publishing.value = false;
  }
}

watch(
  [account, canRead],
  ([, allowed]) => {
    scope += 1;
    request.invalidate();
    calendar.value = undefined;
    editorOpen.value = false;
    auditOpen.value = false;
    publishing.value = false;
    publicationForbidden.value = false;
    editorUnavailable.value = undefined;
    publicationNotice.value = undefined;
    uncertainDraft.value = undefined;
    loadFailed.value = undefined;
    loading.value = false;
    saved.value = false;
    if (allowed) void readYear(year.value);
  },
  { immediate: true },
);

watch(canImport, (allowed) => {
  if (allowed) editorUnavailable.value = undefined;
  else editorOpen.value = false;
});
watch(canPublish, (allowed) => {
  if (allowed) publicationForbidden.value = false;
});

onScopeDispose(() => {
  scope += 1;
  request.invalidate();
});
</script>

<template>
  <div class="flex flex-col gap-4 p-5">
    <KmpPageHeader :title="$t('page.platform.calendar.title')">
      <template v-if="canRead && calendar" #actions>
        <Button :disabled="editorOpen" @click="auditOpen = true">
          {{ $t('page.platform.calendar.audit.title') }}
        </Button>
        <Button
          v-if="canEdit"
          :disabled="controlsLocked || loading || !!loadFailed"
          :type="showPublish ? 'default' : 'primary'"
          @click="openEditor"
        >
          {{
            $t(
              calendar.state === 'UNIMPORTED'
                ? 'page.platform.calendar.editor.start'
                : 'page.platform.calendar.editor.edit',
            )
          }}
        </Button>
        <Button
          v-if="showPublish"
          type="primary"
          :aria-describedby="
            draftHint ? 'national-publication-hint' : undefined
          "
          :disabled="publishing || publishDisabled"
          :loading="publishing"
          @click="publishYear"
        >
          {{
            $t(
              publishing
                ? 'page.platform.calendar.publication.publishing'
                : 'page.platform.calendar.publication.publish',
            )
          }}
        </Button>
      </template>
    </KmpPageHeader>

    <Alert
      v-if="!canRead"
      show-icon
      type="warning"
      :message="$t('page.platform.calendar.loadErrors.forbidden')"
    />

    <div
      v-else
      class="rounded-lg border border-[var(--kmp-border)] bg-[var(--kmp-bg-elevated)] p-5"
    >
      <div class="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-2.5">
          <label
            class="text-sm font-medium text-[var(--kmp-text-secondary)]"
            for="national-calendar-year"
          >
            {{ $t('page.platform.calendar.year') }}
          </label>
          <DateYearPicker
            id="national-calendar-year"
            class="kmp-tabular w-28"
            format="YYYY"
            value-format="YYYY"
            :allow-clear="false"
            :disabled="controlsLocked"
            :value="String(year)"
            @change="(_date, value) => changeYear(value)"
          />
          <span v-if="calendar" id="national-calendar-status" tabindex="-1">
            <KmpStatusPill
              :label="$t(`page.platform.calendar.states.${calendar.state}`)"
              :tone="
                calendar.state === 'PUBLISHED'
                  ? 'success'
                  : calendar.state === 'DRAFT'
                    ? 'info'
                    : 'neutral'
              "
            />
          </span>
        </div>
      </div>

      <p
        v-if="draftHint"
        id="national-publication-hint"
        class="mb-4 text-sm text-muted-foreground"
      >
        {{ $t(`page.platform.calendar.publication.${draftHint}`) }}
      </p>
      <p
        v-if="editorOpen && showPublish"
        class="mb-4 text-sm text-muted-foreground"
      >
        {{ $t('page.platform.calendar.publication.finishEditing') }}
      </p>
      <Alert
        v-if="calendar && !calendar.canMaintain"
        class="mb-4"
        type="info"
        show-icon
        :message="$t('page.platform.calendar.closed')"
      />
      <Alert
        v-if="publicationNotice || saved || editorUnavailable"
        class="mb-4"
        show-icon
        :type="saved || publicationNotice === 'success' ? 'success' : 'warning'"
        :message="
          publicationNotice
            ? $t(`page.platform.calendar.publication.${publicationNotice}`)
            : saved
              ? $t('page.platform.calendar.saved')
              : $t(`page.platform.calendar.errors.${editorUnavailable}`)
        "
      />
      <Alert
        v-if="loadFailed"
        class="mb-4"
        show-icon
        type="error"
        :message="
          $t(`page.platform.calendar.loadErrors.${loadFailed}`, { year })
        "
      >
        <template #action>
          <Button size="small" :disabled="controlsLocked" @click="retryRead">
            {{ $t('page.platform.calendar.reload') }}
          </Button>
        </template>
      </Alert>
      <NationalCalendarYearGrid
        v-if="calendar || loading"
        :days="calendar?.days ?? []"
        :loading="loading && !calendar"
        :year="year"
      />
    </div>

    <NationalCalendarDraftDrawer
      v-if="calendar"
      :calendar="calendar"
      :open="editorOpen"
      @close="editorOpen = false"
      @closed="restoreEditorFocus"
      @refreshed="calendar = $event"
      @saved="onDraftSaved"
      @unavailable="onDraftUnavailable"
    />
    <NationalCalendarAudit
      :open="auditOpen && canRead"
      :refresh="auditRefresh"
      :year="year"
      @close="auditOpen = false"
    />
  </div>
</template>
