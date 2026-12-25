<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { StudentClazzHistoryItem } from '#/api/enrollment';

import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
} from 'antdv-next';
import dayjs from 'dayjs';

import { transferStudentApi } from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { admissionRejected } from '#/features/admissions/model';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import { useTransferSubmission } from '../composables/useTransferSubmission';
import { todayIso, transferEffectiveFromFloor } from '../page-logic';
import ClazzSearchSelect from './ClazzSearchSelect.vue';
import { parseTransferBlock, transferBlockLinkQuery } from './transfer-block';

const props = defineProps<{ studentId: string; studentName: string }>();
const emit = defineEmits<{ saved: [] }>();
const studentId = computed(() => props.studentId);
const access = useEnrollmentAccess();
const router = useRouter();
const today = todayIso();
const transferOpen = ref(false);
const transferSource = ref<null | StudentClazzHistoryItem>(null);
const submission = useTransferSubmission();
const { block, draft } = submission;

/** 调班的日期下界（源生效日次日）；`openTransfer` 打开时按当前源行刷新。 */
const transferFloor = ref(today);
function disabledTransferDate(current: Dayjs) {
  return current.isBefore(dayjs(transferFloor.value), 'day');
}

const effectiveFrom = computed<Dayjs | null>({
  get: () => (draft.effectiveFrom ? dayjs(draft.effectiveFrom) : null),
  set: (value) =>
    submission.update({ effectiveFrom: value?.format('YYYY-MM-DD') ?? null }),
});
const toClazzId = computed<null | string>({
  get: () => draft.toClazzId,
  set: (value) => submission.update({ toClazzId: value }),
});

function closeTransfer(): void {
  submission.close();
  transferSource.value = null;
}

// 不论从确认提交、取消、右上角还是 ESC 关闭，都在这里作废旧请求与阻塞明细。
watch(transferOpen, (open) => {
  if (!open) closeTransfer();
});
// 宿主换学生时组件可能被复用：旧学生的阻塞日期与在途请求都不能带到新档案。
watch(studentId, () => {
  transferOpen.value = false;
  closeTransfer();
});

/** 阻塞日期的日页定位链接；新标签打开以保留当前调班草稿，日页自行核对权限。 */
const blockEntries = computed(() => {
  const current = block.value;
  if (!current) return [];
  return current.dates.map((date) => ({
    date,
    href: router.resolve({
      name: 'AttendanceDaily',
      query: transferBlockLinkQuery(current, date),
    }).href,
  }));
});
const blockMonths = computed(() => block.value?.months ?? []);

function openTransfer(row: StudentClazzHistoryItem): void {
  transferSource.value = row;
  // 下界 = 源生效日次日：选源生效日当天会让后端把源段写成 validFrom − 1 天，必然 90001
  transferFloor.value = transferEffectiveFromFloor({
    fallbackToday: today,
    sourceValidFrom: row.validFrom,
  });
  submission.open({
    effectiveFrom: transferFloor.value,
    sourceClazzId: row.clazzId,
    studentId: studentId.value,
  });
  transferOpen.value = true;
}

async function submitTransfer(): Promise<void> {
  if (!access.canManageMembership.value) return;
  const source = transferSource.value;
  if (
    !source ||
    !draft.toClazzId ||
    !draft.effectiveFrom ||
    source.clazzId === draft.toClazzId ||
    draft.effectiveFrom < transferFloor.value
  ) {
    message.warning($t('page.enrollment.membership.needClazzAndDate'));
    return;
  }
  await submission.submit(
    (request) =>
      transferStudentApi(source.membershipId, {
        commandId: crypto.randomUUID(),
        effectiveFrom: request.effectiveFrom,
        fromClazzId: request.sourceClazzId,
        reason: request.reason,
        studentId: request.studentId,
        toClazzId: request.toClazzId,
      }),
    {
      onBlocked: () => {
        // 60001 已用结构化明细展示；目标班/生效日/原因草稿保持原样，补录后可直接重试。
      },
      onFailed: (error) => {
        const response = pickApiResponse(error);
        if (!admissionRejected(error) || response?.code === 50_004) {
          transferOpen.value = false;
          message.warning($t('page.enrollment.profile.refreshOutcome'));
          emit('saved');
          return;
        }
        message.error(
          resolveErrorMessage(
            response?.code,
            response?.msg,
            $t('page.enrollment.membership.transferFailed'),
          ),
        );
      },
      onSubmitted: (result) => {
        // 关闭由 transferOpen 的 watch 统一处理（作废代次并清阻塞明细）。
        transferOpen.value = false;
        // 调班的源侧结束日 = 生效日 − 1 天，由服务端决定；这里只说清"从哪天起换班"
        message.success(
          $t('page.enrollment.membership.transferSuccess', {
            date: result.targetValidFrom,
          }),
        );
        emit('saved');
      },
      resolveBlock: (error, request) =>
        parseTransferBlock(pickApiResponse(error), {
          clazzId: request.sourceClazzId,
          studentId: request.studentId,
        }),
    },
  );
}

defineExpose({ open: openTransfer });
</script>

<template>
  <!-- 调班 50 -->
  <Modal
    v-model:open="transferOpen"
    :confirm-loading="submission.submitting.value"
    :closable="!submission.submitting.value"
    :mask-closable="!submission.submitting.value"
    :keyboard="!submission.submitting.value"
    :cancel-button-props="{ disabled: submission.submitting.value }"
    :ok-text="$t('page.enrollment.membership.submit')"
    :title="$t('page.enrollment.membership.transferTitle')"
    @cancel="closeTransfer"
    @ok="submitTransfer"
  >
    <Alert
      v-if="block"
      :title="$t('page.enrollment.membership.transferBlockedTitle')"
      class="mb-4"
      show-icon
      type="error"
    >
      <p>{{ $t('page.enrollment.membership.transferBlockedHint') }}</p>
      <ul v-if="blockEntries.length" class="mt-2 list-disc space-y-1 ps-5">
        <li v-for="entry in blockEntries" :key="entry.date">
          <a :href="entry.href" rel="noopener" target="_blank">
            {{ entry.date }}
          </a>
        </li>
      </ul>
      <p v-if="blockMonths.length" class="mt-2">
        {{
          $t('page.enrollment.membership.transferBlockedMonths', {
            months: blockMonths.join('、'),
          })
        }}
      </p>
    </Alert>
    <Form layout="vertical" :disabled="submission.submitting.value">
      <p class="mb-3 break-all">{{ props.studentName }} · {{ studentId }}</p>
      <FormItem :label="$t('page.enrollment.membership.fromClazz')">
        <Input :value="transferSource?.derivedDisplayName" disabled />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.toClazz')" required>
        <ClazzSearchSelect
          v-if="transferOpen"
          v-model="toClazzId"
          :exclude-clazz-id="transferSource?.clazzId"
        />
      </FormItem>
      <FormItem
        :label="$t('page.enrollment.membership.effectiveFrom')"
        required
      >
        <DatePicker
          v-model:value="effectiveFrom"
          :disabled-date="disabledTransferDate"
          class="w-full"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.membership.reason')">
        <Input v-model:value="draft.reason" />
      </FormItem>
    </Form>
  </Modal>
</template>
