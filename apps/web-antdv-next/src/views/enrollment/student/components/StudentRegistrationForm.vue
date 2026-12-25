<script setup lang="ts">
import type { Dayjs } from 'dayjs';

import type { AdmissionCandidate } from '#/api/admissions';
import type { RegisterGuardianContactForm } from '#/api/enrollment';
import type { RegistrationOutcome } from '#/features/admissions/model';

import {
  computed,
  onBeforeUnmount,
  reactive,
  ref,
  shallowRef,
  watch,
} from 'vue';

import { useAccessStore } from '@vben/stores';

import { DictSelect } from '#/components/dict';

import {
  Alert,
  AutoComplete,
  Button,
  DatePicker,
  Form,
  FormItem,
  Input,
  message,
  Modal,
  Radio,
  RadioGroup,
  Spin,
} from 'antdv-next';
import dayjs from 'dayjs';

import { admissionApi } from '#/api/admissions';
import {
  buildRegisterStudentRequest,
  GUARDIAN_NAME_MAX_LENGTH,
  GUARDIAN_PHONE_LENGTH,
  GUARDIAN_RELATION_SUGGESTIONS,
  REGISTER_GUARDIANS_MAX,
  registerStudentApi,
} from '#/api/enrollment';
import { pickApiResponse, resolveErrorMessage } from '#/api/types';
import {
  admissionCommandReused,
  admissionConflict,
  admissionError,
  admissionRejected,
  bookingDecision,
  displayAge,
  displayCandidate,
  guardianPhones,
  stageLabel,
  studentMatchParams,
} from '#/features/admissions/model';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import {
  STUDENT_NAME_MAX_LENGTH,
  todayIso,
  validateRegisterForm,
} from '../page-logic';

const props = defineProps<{
  phone?: string;
  target?: AdmissionCandidate;
  targetUnavailable?: boolean;
}>();
const emit = defineEmits<{
  busy: [busy: boolean];
  cancel: [reused: boolean];
  saved: [outcome: RegistrationOutcome];
  conflict: [];
  refreshTarget: [];
}>();
const target = computed(() => props.target);
const currentCampus = useCampusStore();
const access = useEnrollmentAccess();
const workspace = useAccessStore();
const today = todayIso();
const createForm = reactive<{
  birthDate: Dayjs | null;
  gender: string;
  guardians: RegisterGuardianContactForm[];
  name: string;
}>({
  birthDate: null as Dayjs | null,
  gender: '',
  guardians: [
    { name: '', phone: guardianPhones([props.phone])[0] ?? '', relation: '' },
  ],
  name: '',
});
const creating = ref(false);
const confirming = ref(false);
const commandReused = ref(false);
const reviewTarget = ref(false);
const formRoot = ref<HTMLElement>();
const submitButton = ref<InstanceType<typeof Button>>();
const candidates = shallowRef<AdmissionCandidate[]>([]);
const selected = ref<string>();
const matchPage = ref(0);
const matchPages = ref(0);
const looking = ref(false);
const matchFailed = ref(false);
const invalidSelection = ref(false);
let sequence = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
let disposed = false;
const canMatch = computed(
  () =>
    !target.value &&
    access.canReadAdmission.value &&
    access.canManageAdmission.value &&
    access.canManageStudent.value,
);
const phoneSignature = computed(() =>
  guardianPhones(createForm.guardians.map((item) => item.phone)).join(','),
);
const decision = computed(() => {
  if (target.value) {
    const blocked =
      target.value.stage === 'ENROLLED' ||
      reviewTarget.value ||
      props.targetUnavailable ||
      !access.canManageStudent.value ||
      !access.canManageAdmission.value;
    return blocked ? 'blocked' : 'associate';
  }
  return bookingDecision(
    selected.value,
    !looking.value && !matchFailed.value,
    candidates.value.length > 0 || invalidSelection.value,
  );
});
const submitLabel = computed(() => {
  if (pending.value && !confirming.value) return $t('admissions.retry');
  if (target.value || decision.value === 'associate')
    return $t('admissions.saveAndEnroll', {
      id: target.value?.id ?? selected.value,
    });
  return $t(
    selected.value === 'skip'
      ? 'admissions.standalone'
      : 'page.enrollment.register.submit',
  );
});
const pending = shallowRef<{
  request: ReturnType<typeof buildRegisterStudentRequest>;
  target?: AdmissionCandidate;
}>();
watch(
  [creating, pending, confirming],
  () => emit('busy', creating.value || !!pending.value || confirming.value),
  { flush: 'sync' },
);

async function lookup(page: number) {
  if (!canMatch.value || !phoneSignature.value) return;
  const token = ++sequence;
  looking.value = true;
  matchFailed.value = false;
  try {
    const result = await admissionApi.matches(
      studentMatchParams(phoneSignature.value.split(','), page),
    );
    if (token !== sequence) return;
    if (result.items.some((item) => item.campusId !== currentCampus.campusId))
      throw new Error('校区不匹配');
    const next = page ? [...candidates.value, ...result.items] : result.items;
    candidates.value = [
      ...new Map(next.map((candidate) => [candidate.id, candidate])).values(),
    ];
    matchPage.value = page;
    matchPages.value = Number(result.totalPages);
  } catch {
    if (token === sequence) {
      candidates.value = [];
      matchPages.value = 0;
      matchFailed.value = true;
      if (selected.value !== 'skip') selected.value = undefined;
    }
  } finally {
    if (token === sequence) looking.value = false;
  }
}

watch(
  [phoneSignature, canMatch],
  () => {
    clearTimeout(timer);
    sequence++;
    invalidSelection.value =
      canMatch.value && (invalidSelection.value || !!selected.value);
    selected.value = undefined;
    candidates.value = [];
    matchPage.value = 0;
    matchPages.value = 0;
    matchFailed.value = false;
    looking.value = canMatch.value && !!phoneSignature.value;
    if (looking.value) timer = setTimeout(() => void lookup(0), 300);
  },
  { immediate: true, flush: 'sync' },
);
watch(
  () => workspace.currentTenantId,
  () => {
    sequence++;
    clearTimeout(timer);
    disposed = true;
  },
  { flush: 'sync' },
);

onBeforeUnmount(() => {
  disposed = true;
  sequence++;
  clearTimeout(timer);
});

async function submitCreate() {
  if (
    creating.value ||
    confirming.value ||
    commandReused.value ||
    looking.value ||
    !access.canManageStudent.value ||
    (!pending.value && decision.value === 'blocked')
  )
    return;
  if (!pending.value) {
    const form = {
      ...createForm,
      birthDate: createForm.birthDate?.format('YYYY-MM-DD'),
    };
    const issues = validateRegisterForm(form, today);
    if (issues.length > 0) {
      message.warning($t(`page.enrollment.register.issues.${issues[0]}`));
      formRoot.value?.querySelector<HTMLInputElement>('input')?.focus();
      return;
    }
    const booking =
      target.value ??
      candidates.value.find((item) => item.id === selected.value);
    if (decision.value === 'associate' && !booking) return;
    pending.value = {
      request: buildRegisterStudentRequest(form, crypto.randomUUID()),
      target: booking,
    };
    if (booking?.stage === 'LOST') {
      confirming.value = true;
      const confirmed = await new Promise<boolean>((resolve) => {
        Modal.confirm({
          title: $t('admissions.confirmLost'),
          content: `${booking.campusName} · ${displayCandidate(booking)}`,
          autoFocusButton: 'cancel',
          onOk: () => resolve(true),
          onCancel: () => resolve(false),
        });
      });
      confirming.value = false;
      if (
        !confirmed ||
        disposed ||
        !access.canManageAdmission.value ||
        !access.canManageStudent.value ||
        (target.value && target.value.version !== booking.version)
      ) {
        pending.value = undefined;
        (submitButton.value?.$el as HTMLElement | undefined)?.focus();
        return;
      }
    }
  }

  if (
    pending.value.target &&
    (!access.canManageAdmission.value || !access.canReadAdmission.value)
  )
    return;
  creating.value = true;
  const { request, target: booking } = pending.value;
  try {
    const { commandId, ...newStudent } = request;
    const receipt = booking
      ? await admissionApi.enroll(booking.id, {
          commandId,
          confirmLost: booking.stage === 'LOST',
          expectedVersion: booking.version,
          newStudent,
          origin: target.value ? 'ADMISSION' : 'STUDENT',
        })
      : undefined;
    const result = booking
      ? receipt?.registration
      : await registerStudentApi(request);
    if (disposed) return;
    const studentId = result?.studentId ?? receipt?.studentId ?? '';
    pending.value = undefined;
    emit('saved', {
      admission:
        booking && receipt
          ? { ...booking, id: receipt.admissionId }
          : undefined,
      created: true,
      duplicateLeftHint: result?.duplicateLeftHint,
      origin: target.value ? 'ADMISSION' : 'STUDENT',
      studentId,
      studentName: request.name,
    });
  } catch (error) {
    if (disposed) return;
    const response = pickApiResponse(error);
    const code = Number(response?.code);
    if (admissionCommandReused(error)) {
      pending.value = undefined;
      commandReused.value = true;
      message.error(admissionError(error));
      return;
    }
    if (admissionRejected(error)) pending.value = undefined;
    if (
      booking &&
      (admissionConflict(error) || code === 51_002 || code === 51_007)
    ) {
      selected.value = undefined;
      invalidSelection.value = true;
      if (target.value) {
        reviewTarget.value = true;
        emit('conflict');
      } else void lookup(0);
    }
    if (pending.value) message.error($t('admissions.unknownResult'));
    else if (booking) message.error(admissionError(error));
    else
      message.error(
        resolveErrorMessage(
          response?.code,
          response?.msg,
          $t('page.enrollment.register.failed'),
        ),
      );
  } finally {
    creating.value = false;
  }
}
/** 关系候选：自由文本（D15）⇒ `AutoComplete` 只省打字，不得换成 `Select`。 */
const relationOptions = GUARDIAN_RELATION_SUGGESTIONS.map((value) => ({
  value,
}));

/** 一行空白联系人（`phone` 必填由提交前的校验拦）。 */
function emptyGuardianRow(): RegisterGuardianContactForm {
  return { name: '', phone: '', relation: '' };
}

/** 加一行（上限与后端 `MAX_REGISTER_GUARDIANS` 对齐；到顶就提示，不静默无反应）。 */
function addGuardianRow(): void {
  if (createForm.guardians.length >= REGISTER_GUARDIANS_MAX) {
    message.warning(
      $t('page.enrollment.register.guardians.limitHint', {
        max: REGISTER_GUARDIANS_MAX,
      }),
    );
    return;
  }
  createForm.guardians.push(emptyGuardianRow());
}

/**
 * 删一行——**但不允许删到 0**（增量二 R11：新生建档必须至少一位联系人）。
 *
 * 按钮不置灰而是给提示：置灰后用户只会看到"点不动"，不知道原因。
 */
function removeGuardianRow(index: number): void {
  if (createForm.guardians.length <= 1) {
    message.warning($t('page.enrollment.register.guardians.requiredHint'));
    return;
  }
  createForm.guardians.splice(index, 1);
}

/** 未来日期直接不给出选：后端 `birthDate <= 业务今天` 是硬守卫，本地提前挡掉。 */
function disabledFuture(current: Dayjs): boolean {
  return current.isAfter(dayjs(today), 'day');
}
</script>
<template>
  <div ref="formRoot">
    <Alert
      v-if="pending && !creating && !confirming"
      class="mb-3"
      type="warning"
      :message="$t('admissions.unknownResult')"
    />
    <Alert
      v-if="commandReused"
      class="mb-3"
      type="warning"
      :message="$t('admissions.commandReview')"
      show-icon
    />
    <Form layout="vertical" :disabled="creating || !!pending">
      <Alert
        v-if="target"
        class="mb-4"
        type="info"
        :message="`${displayCandidate(target)} · ${target.campusName} · ${displayAge(target.currentAge)} · ${phone ?? ''}`"
      />
      <FormItem :label="$t('page.enrollment.register.name')" required>
        <Input
          v-model:value="createForm.name"
          :maxlength="STUDENT_NAME_MAX_LENGTH"
          :placeholder="$t('page.enrollment.register.nameHint')"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.register.gender')">
        <DictSelect
          v-model="createForm.gender"
          :allow-clear="true"
          class="w-full"
          dict-code="gender"
          :placeholder="$t('page.enrollment.register.genderHint')"
        />
      </FormItem>
      <FormItem :label="$t('page.enrollment.register.birthDate')">
        <DatePicker
          v-model:value="createForm.birthDate"
          :disabled-date="disabledFuture"
          style="width: 100%"
        />
      </FormItem>
      <!--
          家长联系人（增量二 R11：**至少 1 位，电话必填**）。
          电话是家长的身份与反查键（方案 A）⇒ 姓名/关系都能空，电话不能空。
        -->
      <FormItem
        :label="$t('page.enrollment.register.guardians.title')"
        required
      >
        <div class="flex flex-col gap-2">
          <div
            v-for="(guardian, index) in createForm.guardians"
            :key="index"
            class="grid grid-cols-1 items-start gap-2 sm:grid-cols-[minmax(0,30fr)_minmax(0,38fr)_minmax(0,32fr)_auto]"
          >
            <Input
              v-model:value="guardian.name"
              :maxlength="GUARDIAN_NAME_MAX_LENGTH"
              :placeholder="$t('page.enrollment.register.guardians.nameHint')"
              class="w-full min-w-0"
            />
            <Input
              v-model:value="guardian.phone"
              :maxlength="GUARDIAN_PHONE_LENGTH"
              :placeholder="$t('page.enrollment.register.guardians.phoneHint')"
              class="w-full min-w-0"
            />
            <AutoComplete
              v-model:value="guardian.relation"
              :options="relationOptions"
              :placeholder="
                $t('page.enrollment.register.guardians.relationHint')
              "
              class="w-full min-w-0"
            />
            <Button
              class="justify-self-end"
              danger
              type="text"
              @click="removeGuardianRow(index)"
            >
              {{ $t('page.enrollment.register.guardians.remove') }}
            </Button>
          </div>
          <Button type="dashed" block @click="addGuardianRow">
            {{ $t('page.enrollment.register.guardians.add') }}
          </Button>
          <div class="text-xs text-gray-500">
            {{ $t('page.enrollment.register.guardians.hint') }}
          </div>
        </div>
      </FormItem>
      <fieldset
        v-if="
          !target &&
          (looking || matchFailed || candidates.length || invalidSelection)
        "
        class="mb-4 grid gap-2"
      >
        <legend>{{ $t('admissions.matchTitle') }}</legend>
        <Spin v-if="looking" size="small" />
        <Alert
          v-if="invalidSelection"
          :message="$t('admissions.selectionChanged')"
          type="warning"
        />
        <Alert
          v-if="matchFailed"
          :message="$t('admissions.lookupFailed')"
          type="error"
        />
        <Button v-if="matchFailed" size="small" @click="lookup(0)">
          {{ $t('admissions.retry') }}
        </Button>
        <RadioGroup
          v-model:value="selected"
          class="grid gap-2"
          :disabled="looking"
        >
          <Radio
            v-for="candidate in candidates"
            :key="candidate.id"
            :value="candidate.id"
          >
            {{ candidate.campusName }} · {{ displayCandidate(candidate) }} ·
            {{ displayAge(candidate.currentAge) }} ·
            {{ stageLabel(candidate.stage) }} · {{ candidate.registeredOn }}
          </Radio>
          <Radio value="skip">{{ $t('admissions.skip') }}</Radio>
        </RadioGroup>
        <Button
          v-if="matchPage + 1 < matchPages"
          :loading="looking"
          size="small"
          @click="lookup(matchPage + 1)"
        >
          {{ $t('admissions.more') }}
        </Button>
      </fieldset>
      <Alert
        v-if="target && reviewTarget"
        type="warning"
        :message="$t('admissions.selectionChanged')"
      >
        <template #action>
          <Button v-if="targetUnavailable" @click="emit('refreshTarget')">
            {{ $t('admissions.retry') }}
          </Button>
          <Button
            v-else-if="target.stage !== 'ENROLLED'"
            @click="reviewTarget = false"
          >
            {{ $t('admissions.reviewTarget') }}
          </Button>
        </template>
      </Alert>
      <Alert
        show-icon
        type="info"
        :message="$t('page.enrollment.register.hint')"
      />
    </Form>
    <div class="mt-4 flex justify-end gap-2">
      <Button
        :disabled="creating || !!pending"
        @click="emit('cancel', commandReused)"
      >
        {{ $t('admissions.cancel') }}
      </Button>
      <Button
        ref="submitButton"
        type="primary"
        :disabled="
          confirming ||
          commandReused ||
          looking ||
          !access.canManageStudent.value ||
          (!pending && decision === 'blocked')
        "
        :loading="creating"
        @click="submitCreate"
      >
        {{ submitLabel }}
      </Button>
    </div>
  </div>
</template>
