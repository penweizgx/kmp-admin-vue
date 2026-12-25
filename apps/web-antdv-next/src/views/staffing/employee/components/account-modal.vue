<script lang="ts" setup>
import type { AccountLinkReceipt, EmployeeView } from '#/api/employee';

import { computed, ref, watch } from 'vue';

import {
  Alert,
  Descriptions,
  DescriptionsItem,
  message,
  Modal,
} from 'antdv-next';

import {
  linkEmployeeAccountApi,
  unlinkEmployeeAccountApi,
} from '#/api/employee';
import { describeEmployeeError } from '#/api/employee-utils';
import { accountLinkReceiptKey } from '#/features/staffing/employee-rules';
import { useEmployeeAccess } from '#/features/staffing/useEmployeeAccess';
import { $t } from '#/locales';

/** 管理员工账号绑定或解绑；开通账号的回执区分短信是否发送成功。 */
const props = defineProps<{
  employee: EmployeeView | null;
  mode: 'link' | 'unlink';
  open: boolean;
}>();

const emit = defineEmits<{
  /** 绑定成功（新增或复用都算）：回执一并回传，供页面展示细节。 */
  linked: [receipt: AccountLinkReceipt];
  saved: [recordedEvents: number];
  'update:open': [boolean];
}>();

const access = useEmployeeAccess();
const submitting = ref(false);
const actionError = ref<null | string>(null);
const receipt = ref<AccountLinkReceipt | null>(null);

const linked = computed(() => Boolean(props.employee?.accountId));

const canSubmit = computed(
  () =>
    !submitting.value &&
    (props.mode === 'link'
      ? access.canLinkAccount.value && !linked.value
      : access.canUnlinkAccount.value && linked.value),
);

watch(
  () => [props.open, props.mode, props.employee?.employeeId] as const,
  ([open]) => {
    if (!open) return;
    actionError.value = null;
    receipt.value = null;
  },
  { immediate: true },
);

function close() {
  emit('update:open', false);
}

async function submit() {
  const employee = props.employee;
  if (!employee || !canSubmit.value) return;
  submitting.value = true;
  actionError.value = null;
  try {
    if (props.mode === 'link') {
      const result = await linkEmployeeAccountApi(employee.employeeId);
      receipt.value = result;
      message.success(
        $t(
          `page.staffing.employee.account.receipt.${accountLinkReceiptKey(result)}`,
        ),
      );
      emit('linked', result);
      // ⚠️ 两个事件都要发：`linked` 只带回执细节，**`saved` 才是"数据变了、去重新拉详情"的信号**。
      // 真实后端自测抓到过一次：只发 `linked` 时详情页不刷新，卡片继续显示「未绑定」、
      // 「绑定」按钮仍可点 —— 状态是错的，而且再点一次会拿到"该员工已绑定账号"的业务错误。
      emit('saved', result.recordedEvents);
    } else {
      const result = await unlinkEmployeeAccountApi(employee.employeeId);
      message.success($t('page.staffing.employee.account.unlinkSuccess'));
      emit('saved', result.recordedEvents);
    }
    close();
  } catch (error) {
    actionError.value = describeEmployeeError(error).message;
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Modal
    :cancel-text="$t('page.staffing.employee.common.cancel')"
    :confirm-loading="submitting"
    :ok-button-props="{ danger: mode === 'unlink', disabled: !canSubmit }"
    :ok-text="
      $t(
        mode === 'link'
          ? 'page.staffing.employee.account.linkSubmit'
          : 'page.staffing.employee.account.unlinkSubmit',
      )
    "
    :open="open"
    :title="
      $t(
        mode === 'link'
          ? 'page.staffing.employee.account.linkTitle'
          : 'page.staffing.employee.account.unlinkTitle',
      )
    "
    @cancel="close"
    @ok="submit"
  >
    <p v-if="employee" class="font-medium">{{ employee.name }}</p>

    <Descriptions class="my-3" :column="1" size="small">
      <DescriptionsItem
        :label="$t('page.staffing.employee.account.phoneLabel')"
      >
        {{ employee?.phone ?? '—' }}
      </DescriptionsItem>
      <DescriptionsItem
        :label="$t('page.staffing.employee.account.currentLabel')"
      >
        {{
          employee?.accountId ?? $t('page.staffing.employee.account.notLinked')
        }}
      </DescriptionsItem>
    </Descriptions>

    <template v-if="mode === 'link'">
      <Alert
        class="mb-3"
        :description="$t('page.staffing.employee.account.linkHintDetail')"
        :message="$t('page.staffing.employee.account.linkHint')"
        show-icon
        type="info"
      />
      <Alert
        v-if="linked"
        class="mb-3"
        :message="$t('page.staffing.employee.account.alreadyLinked')"
        show-icon
        type="warning"
      />
      <Alert
        v-if="!access.canLinkAccount.value"
        class="mb-3"
        :message="$t('page.staffing.employee.account.noLinkPermission')"
        show-icon
        type="warning"
      />
    </template>

    <template v-else>
      <Alert
        class="mb-3"
        :description="$t('page.staffing.employee.account.unlinkHintDetail')"
        :message="$t('page.staffing.employee.account.unlinkHint')"
        show-icon
        type="warning"
      />
      <Alert
        v-if="!linked"
        class="mb-3"
        :message="$t('page.staffing.employee.account.notLinked')"
        show-icon
        type="info"
      />
      <Alert
        v-if="!access.canUnlinkAccount.value"
        class="mb-3"
        :message="$t('page.staffing.employee.account.noUnlinkPermission')"
        show-icon
        type="warning"
      />
    </template>

    <Alert
      v-if="actionError"
      class="mt-3"
      :message="actionError"
      show-icon
      type="error"
    />
  </Modal>
</template>
