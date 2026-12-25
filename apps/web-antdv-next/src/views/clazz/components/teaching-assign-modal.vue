<script lang="ts" setup>
import type { Dayjs } from 'dayjs';

import type { ClazzTeachingView } from '#/api/clazz-teaching';
import type { TeachingType } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  DatePicker,
  Form,
  FormItem,
  message,
  Modal,
  Select,
} from 'antdv-next';
import dayjs from 'dayjs';

import { findClazzTeaching } from '#/api/clazz-teaching';
import { assignTeachingApi } from '#/api/employee';
import {
  describeEmployeeError,
  shouldRefreshAfterError,
  TEACHING_TYPES,
} from '#/api/employee-utils';
import { resolveTeachingTypeLabel } from '#/features/staffing/employee-rules';
import { $t } from '#/locales';

import ClazzTeachingEmployeeSelect from './employee-search-select.vue';

/** 分配任教复用员工写端点；候选搜索、类型预检与提交各自独立。 */
defineOptions({ name: 'ClazzTeachingAssignModal' });

const props = defineProps<{
  clazzId: string;
  open: boolean;
  /** 本班当前生效中的任教段（用于精确的本地预检，见文件头第 3 条）。 */
  rows: ClazzTeachingView[];
}>();

const emit = defineEmits<{
  (event: 'saved'): void;
  (event: 'update:open', value: boolean): void;
}>();

const employeeId = ref<null | string>(null);
const type = ref<TeachingType>('HEAD_TEACHER');
const fromDate = ref<Dayjs | null>(dayjs());
const submitting = ref(false);
const actionError = ref<null | string>(null);

const typeOptions = computed(() =>
  TEACHING_TYPES.map((item) => ({
    label: resolveTeachingTypeLabel(item),
    value: item,
  })),
);

/** 精确预检：**同一个人 + 同一个类型**已在本班生效 ⇒ 后端会答 `30011`。 */
const conflict = computed(() =>
  findClazzTeaching(props.rows, employeeId.value, type.value),
);

const canSubmit = computed(
  () => Boolean(employeeId.value) && Boolean(fromDate.value) && !conflict.value,
);

watch(
  () => props.open,
  (open) => {
    if (!open) return;
    employeeId.value = null;
    // 默认班主任：三类齐全，改选即可（含生活老师）
    type.value = 'HEAD_TEACHER';
    fromDate.value = dayjs();
    actionError.value = null;
  },
);

function close(): void {
  emit('update:open', false);
}

async function submit(): Promise<void> {
  const target = employeeId.value;
  if (!target || !fromDate.value) return;
  submitting.value = true;
  actionError.value = null;
  try {
    const receipt = await assignTeachingApi(target, {
      clazzId: props.clazzId,
      fromDate: fromDate.value.format('YYYY-MM-DD'),
      type: type.value,
    });
    message.success(
      receipt.recordedEvents > 0
        ? $t('page.clazz.teaching.assignSuccess')
        : $t('page.clazz.teaching.assignNoChange'),
    );
    // 刷新**只刷新任课教师区块**（由父组件执行），不整页重载
    emit('saved');
    close();
  } catch (error) {
    const described = describeEmployeeError(error);
    actionError.value = described.message;
    // 数据已过期（该段已结束 / 员工已注销 / 状态守卫拒绝）⇒ 让父组件重取一次再让用户重试
    if (shouldRefreshAfterError(described.kind)) emit('saved');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Modal
    :cancel-text="$t('page.clazz.teaching.cancel')"
    :confirm-loading="submitting"
    :ok-button-props="{ disabled: !canSubmit }"
    :ok-text="$t('page.clazz.teaching.assignSubmit')"
    :open="open"
    :title="$t('page.clazz.teaching.assignTitle')"
    :width="560"
    @cancel="close"
    @ok="submit"
  >
    <Alert
      class="mb-3"
      :message="$t('page.clazz.teaching.assignHint')"
      show-icon
      type="info"
    />

    <!-- `v-if="open"`：每次打开都是一次全新搜索（关键字、页码、已加载页都从零开始） -->
    <Form v-if="open" :label-col="{ span: 5 }" :wrapper-col="{ span: 19 }">
      <FormItem :label="$t('page.clazz.teaching.employeeLabel')" required>
        <ClazzTeachingEmployeeSelect v-model="employeeId" />
      </FormItem>
      <FormItem :label="$t('page.clazz.teaching.typeLabel')" required>
        <Select v-model:value="type" :options="typeOptions" class="w-full" />
      </FormItem>
      <FormItem :label="$t('page.clazz.teaching.fromDateLabel')" required>
        <DatePicker
          v-model:value="fromDate"
          :allow-clear="false"
          class="w-full"
        />
      </FormItem>
    </Form>

    <Alert
      v-if="conflict"
      class="mt-3"
      :description="
        $t('page.clazz.teaching.conflictDetail', {
          name: conflict.employeeName,
          type: resolveTeachingTypeLabel(conflict.type, conflict.typeName),
          from: conflict.fromDate,
        })
      "
      :message="$t('page.clazz.teaching.conflict')"
      show-icon
      type="warning"
    />

    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
