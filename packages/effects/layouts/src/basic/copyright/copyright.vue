<script lang="ts" setup>
interface Props {
  companyName?: string;
  companySiteLink?: string;
  date?: string;
  icp?: string;
  icpLink?: string;
}

defineOptions({
  name: 'Copyright',
});

withDefaults(defineProps<Props>(), {
  companyName: '',
  companySiteLink: '',
  date: '2026',
  icp: '',
  icpLink: '',
});
</script>

<template>
  <div v-if="icp || companyName" class="text-md flex-center">
    <!-- ICP Link -->
    <a
      v-if="icp"
      :href="icpLink || 'https://beian.miit.gov.cn/'"
      class="mx-1 hover:text-primary-hover"
      rel="noopener noreferrer"
      target="_blank"
    >
      {{ icp }}
    </a>

    <!-- Copyright Text -->
    <template v-if="companyName">
      Copyright © {{ date }}

      <!-- Company Link -->
      <a
        :href="companySiteLink || 'javascript:void(0)'"
        class="mx-1 hover:text-primary-hover"
        target="_blank"
      >
        {{ companyName }}
      </a>
    </template>
  </div>
</template>
