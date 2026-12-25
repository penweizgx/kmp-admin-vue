<script setup lang="ts">
import type { RegistrationOutcome } from '#/features/admissions/model';

import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
} from 'vue';
import { useRouter } from 'vue-router';

import { Alert, Button, Tag } from 'antdv-next';

import { getBillingCampuses } from '#/api/billing';
import { displayCandidate, hasChargeAccess } from '#/features/admissions/model';
import { useAdmissionJourneyScope } from '#/features/enrollment/useAdmissionJourneyScope';
import { $t } from '#/locales';
import { useCampusStore } from '#/store/campus';

import { useEnrollmentAccess } from '../../composables/useEnrollmentAccess';
import { duplicateLeftHintText } from '../page-logic';

const props = defineProps<{ outcome: RegistrationOutcome }>();
const emit = defineEmits<{ openStudent: [id: string]; done: []; charge: [] }>();
const router = useRouter();
const currentCampus = useCampusStore();
const access = useEnrollmentAccess();
const scope = useAdmissionJourneyScope();
const canReadStudent = access.canReadStudent;
const heading = ref<HTMLElement>();
const canCheckCharge = computed(
  () => !!props.outcome.admission && hasChargeAccess(access.accessCodes.value),
);
const canCharge = ref(false);
const chargeFailed = ref(false);
let sequence = 0;

async function checkCharge() {
  const token = ++sequence;
  canCharge.value = false;
  chargeFailed.value = false;
  if (!canCheckCharge.value || !scope.value) return;
  try {
    const campuses = await getBillingCampuses();
    if (sequence !== token) return;
    canCharge.value = campuses.some(
      (campus) =>
        campus.id === currentCampus.campusId &&
        campus.id === props.outcome.admission?.campusId &&
        hasChargeAccess(campus.permissions),
    );
  } catch {
    if (sequence === token) chargeFailed.value = true;
  }
}

watch(
  [canCheckCharge, scope, () => props.outcome.admission?.campusId],
  checkCharge,
  { immediate: true },
);
onMounted(async () => {
  await nextTick();
  heading.value?.focus();
});

function openCharge() {
  if (!canCharge.value || !canCheckCharge.value || !props.outcome.admission)
    return;
  const target = {
    name: 'BillingCharge',
    query: {
      campus: props.outcome.admission.campusId,
      student: props.outcome.studentId,
    },
  };
  emit('charge');
  void router.push(target);
}
onBeforeUnmount(() => {
  sequence++;
});
</script>

<template>
  <section class="grid min-w-0 gap-4" aria-live="polite">
    <h2 ref="heading" tabindex="-1" class="text-lg font-semibold">
      {{
        $t(
          outcome.admission
            ? 'admissions.bookingSuccess'
            : 'admissions.registrationSuccess',
        )
      }}
    </h2>
    <div class="rounded-md border border-border bg-muted p-4">
      <p class="break-all font-semibold">
        {{ outcome.studentName }} ·
        {{ $t('admissions.studentNumber', { id: outcome.studentId }) }}
      </p>
      <p v-if="outcome.admission" class="mt-2 break-words">
        {{ outcome.admission.campusName }} ·
        {{ displayCandidate(outcome.admission) }}
        <Tag color="success">{{ $t('admissions.stage.ENROLLED') }}</Tag>
      </p>
      <p v-else class="mt-2">{{ $t('admissions.noAssociation') }}</p>
    </div>
    <div class="grid gap-2">
      <p>
        {{
          $t(
            outcome.created
              ? 'admissions.recordCreated'
              : 'admissions.recordPreserved',
          )
        }}
      </p>
      <p>{{ $t('admissions.noFurtherActions') }}</p>
    </div>
    <Alert
      v-if="outcome.duplicateLeftHint"
      type="info"
      show-icon
      :message="$t('admissions.duplicateReceiptTitle')"
      :description="
        canReadStudent
          ? $t('admissions.duplicateReceiptDetails', {
              person:
                duplicateLeftHintText(outcome.duplicateLeftHint) ??
                outcome.duplicateLeftHint.name,
              id: outcome.duplicateLeftHint.studentId,
            })
          : $t('admissions.duplicateReceiptBody')
      "
    >
      <template v-if="canReadStudent" #action>
        <Button
          type="link"
          @click="
            outcome.duplicateLeftHint &&
            emit('openStudent', outcome.duplicateLeftHint.studentId)
          "
        >
          {{ $t('admissions.viewFormerRecord') }}
        </Button>
      </template>
    </Alert>
    <div class="flex flex-wrap gap-2">
      <Button
        v-if="canReadStudent"
        @click="emit('openStudent', outcome.studentId)"
      >
        {{ $t('admissions.viewStudent') }}
      </Button>
      <Button v-if="canCharge && canCheckCharge" @click="openCharge">
        {{ $t('admissions.goCharge') }}
      </Button>
      <Button v-if="chargeFailed && canCheckCharge" @click="checkCharge">
        {{ $t('admissions.retryCharge') }}
      </Button>
    </div>
    <p v-if="canReadStudent" class="text-muted-foreground">
      {{ $t('admissions.assignHint') }}
    </p>
    <div class="flex justify-end">
      <Button type="primary" @click="emit('done')">
        {{
          $t(
            outcome.origin === 'ADMISSION'
              ? 'admissions.backAdmission'
              : 'admissions.backStudents',
          )
        }}
      </Button>
    </div>
  </section>
</template>
