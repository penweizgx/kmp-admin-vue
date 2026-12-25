<script setup lang="ts">
import type { BillingCommand } from '#/features/billing/useBillingCommand';

import { Alert, Button, Modal, Space } from 'antdv-next';

const { command } = defineProps<{ command: BillingCommand }>();
</script>

<template>
  <Alert
    v-if="command.error.value && !command.confirmation.value"
    show-icon
    type="error"
    :message="command.error.value"
  />
  <Modal
    :open="Boolean(command.confirmation.value)"
    :title="command.confirmation.value?.title"
    :z-index="1200"
    :closable="!command.busy.value && command.mode.value === 'confirm'"
    :keyboard="!command.busy.value && command.mode.value === 'confirm'"
    :mask-closable="false"
    @cancel="command.close"
  >
    <slot>
      <ul class="space-y-2">
        <li
          v-for="(detail, index) in command.confirmation.value?.details"
          :key="index"
        >
          {{ detail }}
        </li>
      </ul>
    </slot>
    <Alert
      v-if="command.error.value"
      class="my-3"
      show-icon
      type="warning"
      :message="command.error.value"
    />
    <p class="break-all" v-if="command.mode.value !== 'confirm'">
      操作编号 {{ command.commandId.value }}
    </p>
    <template #footer>
      <Space wrap>
        <Button
          v-if="command.mode.value === 'confirm'"
          :disabled="command.busy.value"
          @click="command.close"
        >
          返回修改
        </Button>
        <Button
          v-if="command.mode.value !== 'confirm'"
          type="primary"
          :loading="command.busy.value"
          @click="command.checkReceipt"
        >
          核对回执
        </Button>
        <Button
          v-if="command.mode.value !== 'unknown'"
          :type="command.mode.value === 'retry' ? 'default' : 'primary'"
          :loading="command.busy.value"
          @click="command.submit"
        >
          {{
            command.mode.value === 'retry'
              ? '使用原编号重试登记'
              : (command.confirmation.value?.acceptText ?? '确认登记')
          }}
        </Button>
      </Space>
    </template>
  </Modal>
</template>
