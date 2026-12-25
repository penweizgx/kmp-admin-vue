<script lang="ts" setup>
import type {
  EnrollmentErrorKind,
  GuardianContactView,
} from '#/api/enrollment-utils';

import { computed, onMounted, ref, watch } from 'vue';

import {
  Alert,
  Button,
  Card,
  Empty,
  message,
  Modal,
  Space,
  Spin,
  Table,
  Tooltip,
} from 'antdv-next';

import {
  listGuardianContactsApi,
  removeGuardianContactApi,
} from '#/api/enrollment';
import {
  describeEnrollmentError,
  shouldReloadAfterError,
} from '#/api/enrollment-utils';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import { useLatestRequest } from '#/composables/useLatestRequest';
import { $t } from '#/locales';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import GuardianContactModal from './guardian-contact-modal.vue';

/** 家长联系人独立加载和维护；学生不存在、正常空态与请求失败分别展示。 */
defineOptions({ name: 'GuardianContactsCard' });

const props = defineProps<{
  /** 当前学生 id（详情页给的 `studentId`，原文透传，不做任何数字化）。 */
  studentId: string;
}>();

const access = useEnrollmentAccess();

const rows = ref<GuardianContactView[]>([]);
const loading = ref(false);
const failure = ref<null | { kind: EnrollmentErrorKind; message: string }>(
  null,
);
/**
 * 是否**已经出过一次结果**。
 *
 * 没有它会出现一次加载期闪现：`onMounted` 在首次渲染之后才跑，首帧 `state` 是 `empty`
 * ⇒ 用户先看到"还没有登记家长联系人"，请求回来才变成真数据——那与"真的没有"是两个结论。
 */
const loaded = ref(false);

const state = computed<'empty' | 'failed' | 'notFound' | 'ready'>(() => {
  if (failure.value) {
    return failure.value.kind === 'notActive' ? 'notFound' : 'failed';
  }
  return rows.value.length > 0 ? 'ready' : 'empty';
});

/** 缺读码时不发请求（见头注第四条）。 */
const blockedByPermission = computed(() => !access.canReadStudent.value);

const canManage = computed(() => access.canManageGuardian.value);

const failureDetail = computed(() => failure.value?.message ?? '');

const columns = [
  { key: 'name', title: $t('page.enrollment.guardian.columns.name') },
  { key: 'phone', title: $t('page.enrollment.guardian.columns.phone') },
  { key: 'relation', title: $t('page.enrollment.guardian.columns.relation') },
  {
    key: 'actions',
    title: $t('page.enrollment.guardian.columns.actions'),
    width: 140,
  },
];

const contactsRequest = useLatestRequest();

async function reload(): Promise<void> {
  contactsRequest.invalidate();
  if (blockedByPermission.value) {
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    loading.value = false;
    return;
  }
  if (!props.studentId) {
    rows.value = [];
    failure.value = { kind: 'notActive', message: '' };
    loading.value = false;
    loaded.value = true;
    return;
  }

  loading.value = true;
  failure.value = null;
  const studentId = props.studentId;
  await contactsRequest.run(() => listGuardianContactsApi(studentId), {
    onResult: (view) => {
      rows.value = view.items;
    },
    onError: (error) => {
      const response = pickApiResponse(error);
      rows.value = [];
      failure.value = {
        kind: describeEnrollmentError(error),
        message: resolveErrorMessage(
          response?.code,
          response?.msg,
          $t('page.enrollment.guardian.loadFailed'),
        ),
      };
    },
    onSettled: () => {
      loading.value = false;
      loaded.value = true;
    },
  });
}

onMounted(reload);

watch(
  () => [props.studentId, blockedByPermission.value] as const,
  () => {
    // 换学生时先清空（含"已出过结果"标记），避免把上一个孩子的家长显示成这个孩子的
    rows.value = [];
    failure.value = null;
    loaded.value = false;
    void reload();
  },
  { flush: 'sync' },
);

// ── 新增 / 更正 ──────────────────────────────────────────────────────────────

const modalOpen = ref(false);
const editing = ref<GuardianContactView | null>(null);

function openAdd(): void {
  if (!canManage.value) return;
  editing.value = null;
  modalOpen.value = true;
}

function openEdit(row: GuardianContactView): void {
  if (!canManage.value) return;
  editing.value = row;
  modalOpen.value = true;
}

// ── 删除（二次确认）─────────────────────────────────────────────────────────

const removeTarget = ref<GuardianContactView | null>(null);
const removing = ref(false);
const removeError = ref<null | string>(null);

function openRemove(row: GuardianContactView): void {
  if (!canManage.value) return;
  removeTarget.value = row;
  removeError.value = null;
}

function closeRemove(): void {
  removeTarget.value = null;
  removeError.value = null;
}

async function confirmRemove(): Promise<void> {
  const target = removeTarget.value;
  if (!target) return;
  removing.value = true;
  removeError.value = null;
  try {
    await removeGuardianContactApi(target.contactId, {
      commandId: crypto.randomUUID(),
    });
    message.success($t('page.enrollment.guardian.removeSuccess'));
    closeRemove();
    await reload();
  } catch (error) {
    const response = pickApiResponse(error);
    const kind = describeEnrollmentError(error);
    removeError.value = resolveErrorMessage(
      response?.code,
      response?.msg,
      $t('page.enrollment.guardian.failed'),
    );
    // 50005 = 这条联系人已经不是最新真相（别人删过了 / 页面数据过期）⇒ 重取本区块
    if (shouldReloadAfterError(kind)) await reload();
  } finally {
    removing.value = false;
  }
}

/** 未填字段显示"未填写"：家长可以只留一个电话，这不是缺数据。 */
function display(value: null | string): string {
  return value && value.trim() ? value : $t('page.enrollment.guardian.unset');
}
</script>

<template>
  <Card size="small" :title="$t('page.enrollment.guardian.title')">
    <template #extra>
      <Tooltip
        :title="canManage ? '' : $t('page.enrollment.guardian.manageDenied')"
      >
        <span>
          <Button
            :disabled="!canManage"
            size="small"
            type="primary"
            @click="openAdd"
          >
            {{ $t('page.enrollment.guardian.entry') }}
          </Button>
        </span>
      </Tooltip>
    </template>

    <Alert
      v-if="blockedByPermission"
      :message="$t('page.enrollment.guardian.denied')"
      show-icon
      type="warning"
    />

    <Spin v-else :spinning="loading">
      <!-- 第一次结果回来之前什么都不下结论 -->
      <div v-if="!loaded" class="min-h-16"></div>

      <template v-else-if="state === 'ready'">
        <Table
          :columns="columns"
          :data-source="rows"
          :pagination="false"
          :row-key="(record: GuardianContactView) => record.contactId"
          size="small"
        >
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'name'">
              {{ display(record.name) }}
            </template>
            <template v-else-if="column.key === 'phone'">
              {{ record.phone }}
            </template>
            <template v-else-if="column.key === 'relation'">
              {{ display(record.relation) }}
            </template>
            <template v-else-if="column.key === 'actions'">
              <Space size="small">
                <Tooltip
                  :title="
                    canManage ? '' : $t('page.enrollment.guardian.manageDenied')
                  "
                >
                  <span>
                    <Button
                      :disabled="!canManage"
                      size="small"
                      type="link"
                      @click="openEdit(record)"
                    >
                      {{ $t('page.enrollment.guardian.editEntry') }}
                    </Button>
                  </span>
                </Tooltip>
                <Tooltip
                  :title="
                    canManage ? '' : $t('page.enrollment.guardian.manageDenied')
                  "
                >
                  <span>
                    <Button
                      :disabled="!canManage"
                      danger
                      size="small"
                      type="link"
                      @click="openRemove(record)"
                    >
                      {{ $t('page.enrollment.guardian.removeEntry') }}
                    </Button>
                  </span>
                </Tooltip>
              </Space>
            </template>
          </template>
        </Table>
      </template>

      <!-- 200 + []：家长是选填的（R6），空是正常业务态 -->
      <Empty
        v-else-if="state === 'empty'"
        :description="$t('page.enrollment.guardian.empty')"
      />

      <!-- 400 + 50001：学生不存在（响亮拒绝，不是空数组）。详情**故意不展示后端 msg**：
           深链里 studentId 非数字时后端回的是框架异常原文，贴给用户没有意义，
           这一支只有一句结论要传达 -->
      <Alert
        v-else-if="state === 'notFound'"
        :message="$t('page.enrollment.guardian.studentNotFound')"
        show-icon
        type="error"
      />

      <template v-else>
        <Space direction="vertical" size="small">
          <Alert
            :description="failureDetail"
            :message="$t('page.enrollment.guardian.loadFailed')"
            show-icon
            type="error"
          />
          <Button size="small" @click="reload">
            {{ $t('page.enrollment.guardian.refresh') }}
          </Button>
        </Space>
      </template>
    </Spin>

    <GuardianContactModal
      v-model:open="modalOpen"
      :contact="editing"
      :student-id="studentId"
      @saved="reload"
    />

    <Modal
      :cancel-text="$t('page.enrollment.guardian.cancel')"
      :confirm-loading="removing"
      :ok-button-props="{ danger: true }"
      :ok-text="$t('page.enrollment.guardian.removeEntry')"
      :open="removeTarget !== null"
      :title="$t('page.enrollment.guardian.removeTitle')"
      :width="520"
      @cancel="closeRemove"
      @ok="confirmRemove"
    >
      <template v-if="removeTarget">
        <p class="font-medium">
          {{ display(removeTarget.name) }}（{{ removeTarget.phone }}）
        </p>
        <Alert
          class="mt-3"
          :description="
            removeTarget.name
              ? $t('page.enrollment.guardian.removeConfirm', {
                  name: removeTarget.name,
                })
              : $t('page.enrollment.guardian.removeConfirmNoName', {
                  phone: removeTarget.phone,
                })
          "
          show-icon
          type="warning"
        />
        <Alert
          v-if="removeError"
          class="mt-3"
          :message="removeError"
          show-icon
          type="error"
        />
      </template>
    </Modal>
  </Card>
</template>
