<script setup lang="ts">
import type {
  UnlockRequestStatus,
  UnlockRequestView,
} from '#/api/attendance-types';

import { ref, watch } from 'vue';

import {
  Button,
  Drawer,
  Empty,
  Input,
  message,
  Modal,
  Select,
  Spin,
  Table,
  Tag,
} from 'antdv-next';

import {
  approveUnlockRequestApi,
  listUnlockRequestsApi,
  rejectUnlockRequestApi,
} from '#/api/attendance';
import { $t } from '#/locales';

const props = defineProps<{
  campusId: string;
  clazzId?: string;
  month?: string;
  open: boolean;
}>();
const emit = defineEmits<{
  decided: [];
  'update:open': [value: boolean];
}>();

const loading = ref(false);
const items = ref<UnlockRequestView[]>([]);
const statusFilter = ref<'ALL' | UnlockRequestStatus>('ALL');
const rejectTarget = ref<null | UnlockRequestView>(null);
const rejectReason = ref('');
const submitting = ref(false);

const STATUS_COLORS: Record<UnlockRequestStatus, string> = {
  APPROVED: 'success',
  PENDING_REVIEW: 'warning',
  REJECTED: 'default',
};

const columns = [
  {
    dataIndex: 'studentName',
    key: 'student',
    title: $t('attendance.unlock.colStudent'),
  },
  {
    dataIndex: 'targetArchiveVersion',
    key: 'version',
    title: $t('attendance.unlock.colVersion'),
    width: 90,
  },
  {
    dataIndex: 'reason',
    key: 'reason',
    title: $t('attendance.unlock.colReason'),
  },
  {
    dataIndex: 'requestedByName',
    key: 'applicant',
    title: $t('attendance.unlock.colApplicant'),
    width: 120,
  },
  {
    dataIndex: 'status',
    key: 'status',
    title: $t('attendance.unlock.colStatus'),
    width: 100,
  },
  { key: 'actions', title: $t('attendance.unlock.colActions'), width: 150 },
];

async function load() {
  if (!props.open || !props.campusId) return;
  loading.value = true;
  try {
    const res = await listUnlockRequestsApi({
      campusId: props.campusId,
      clazzId: props.clazzId,
      month: props.month,
      page: 1,
      size: 50,
      status: statusFilter.value === 'ALL' ? undefined : statusFilter.value,
    });
    items.value = res.items;
  } finally {
    loading.value = false;
  }
}

watch(
  () => [
    props.open,
    props.campusId,
    props.clazzId,
    props.month,
    statusFilter.value,
  ],
  load,
);

function canAction(record: UnlockRequestView, action: string) {
  return record.actions.some((a) => a.action === action && a.allowed);
}

async function approve(record: UnlockRequestView) {
  submitting.value = true;
  try {
    await approveUnlockRequestApi(record.requestId, {
      campusId: props.campusId,
      commandId: crypto.randomUUID(),
      expectedVersion: record.version,
    });
    message.success($t('attendance.unlock.approveSuccess'));
    emit('decided');
    await load();
  } finally {
    submitting.value = false;
  }
}

function openReject(record: UnlockRequestView) {
  rejectTarget.value = record;
  rejectReason.value = '';
}

async function confirmReject() {
  const target = rejectTarget.value;
  if (!target) return;
  const reason = rejectReason.value.trim();
  if (!reason) {
    message.warning($t('attendance.unlock.reasonRequired'));
    return;
  }
  submitting.value = true;
  try {
    await rejectUnlockRequestApi(target.requestId, {
      campusId: props.campusId,
      commandId: crypto.randomUUID(),
      expectedVersion: target.version,
      reason,
    });
    message.success($t('attendance.unlock.rejectSuccess'));
    rejectTarget.value = null;
    emit('decided');
    await load();
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Drawer
    :open="open"
    :title="$t('attendance.unlock.drawerTitle')"
    width="760px"
    @close="emit('update:open', false)"
  >
    <div class="space-y-3">
      <div class="flex items-center justify-between gap-2">
        <Select
          v-model:value="statusFilter"
          :options="[
            { label: $t('attendance.unlock.statusAll'), value: 'ALL' },
            {
              label: $t('attendance.unlock.status.PENDING_REVIEW'),
              value: 'PENDING_REVIEW',
            },
            {
              label: $t('attendance.unlock.status.APPROVED'),
              value: 'APPROVED',
            },
            {
              label: $t('attendance.unlock.status.REJECTED'),
              value: 'REJECTED',
            },
          ]"
          class="w-[150px]"
        />
        <Button :loading="loading" @click="load">
          {{ $t('attendance.page.refresh') }}
        </Button>
      </div>

      <Spin :spinning="loading">
        <Empty
          v-if="!loading && items.length === 0"
          :description="$t('attendance.unlock.empty')"
        />
        <Table
          v-else
          :columns="columns"
          :data-source="items"
          :pagination="false"
          row-key="requestId"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'student'">
              {{ record.studentName || record.studentId }}
            </template>
            <template v-else-if="column.key === 'version'">
              V{{ record.targetArchiveVersion }}
            </template>
            <template v-else-if="column.key === 'applicant'">
              {{ record.requestedByName || record.requestedBy }}
            </template>
            <template v-else-if="column.key === 'status'">
              <Tag :color="STATUS_COLORS[record.status as UnlockRequestStatus]">
                {{ $t(`attendance.unlock.status.${record.status}`) }}
              </Tag>
            </template>
            <template v-else-if="column.key === 'actions'">
              <div class="flex items-center gap-1">
                <Button
                  :disabled="
                    !canAction(record as UnlockRequestView, 'APPROVE') ||
                    submitting
                  "
                  size="small"
                  type="primary"
                  @click="approve(record as UnlockRequestView)"
                >
                  {{ $t('attendance.unlock.approve') }}
                </Button>
                <Button
                  :disabled="
                    !canAction(record as UnlockRequestView, 'REJECT') ||
                    submitting
                  "
                  danger
                  size="small"
                  @click="openReject(record as UnlockRequestView)"
                >
                  {{ $t('attendance.unlock.reject') }}
                </Button>
              </div>
            </template>
          </template>
        </Table>
      </Spin>
    </div>

    <Modal
      :confirm-loading="submitting"
      :open="Boolean(rejectTarget)"
      :title="$t('attendance.unlock.rejectTitle')"
      @cancel="rejectTarget = null"
      @ok="confirmReject"
    >
      <div class="space-y-2">
        <p class="text-sm text-muted-foreground">
          {{ $t('attendance.unlock.rejectHint') }}
        </p>
        <Input.TextArea
          v-model:value="rejectReason"
          :maxlength="1000"
          :placeholder="$t('attendance.unlock.reasonPlaceholder')"
          :rows="3"
        />
      </div>
    </Modal>
  </Drawer>
</template>
