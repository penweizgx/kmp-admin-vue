<script lang="ts" setup>
defineOptions({ name: 'AuthHeroIllustration' });
</script>

<template>
  <div
    aria-hidden="true"
    class="kmp-auth-hero relative flex w-full max-w-[440px] items-center justify-center select-none"
  >
    <svg
      class="h-auto w-full overflow-visible"
      fill="none"
      viewBox="0 0 440 310"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <radialGradient id="kmp-hero-glow" cx="50%" cy="50%" r="50%">
          <stop offset="0%" stop-color="#4F46E5" stop-opacity="0.22" />
          <stop offset="65%" stop-color="#818CF8" stop-opacity="0.08" />
          <stop offset="100%" stop-color="#4F46E5" stop-opacity="0" />
        </radialGradient>
        <linearGradient id="kmp-indigo-grad" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stop-color="#4F46E5" />
          <stop offset="100%" stop-color="#7C3AED" />
        </linearGradient>
        <linearGradient id="kmp-bar-grad" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stop-color="#6366F1" />
          <stop offset="100%" stop-color="#4F46E5" stop-opacity="0.72" />
        </linearGradient>
        <linearGradient id="kmp-emerald-grad" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0%" stop-color="#10B981" />
          <stop offset="100%" stop-color="#059669" />
        </linearGradient>
        <filter
          id="kmp-card-shadow"
          color-interpolation-filters="sRGB"
          filterUnits="userSpaceOnUse"
          height="240"
          width="320"
          x="60"
          y="42"
        >
          <feDropShadow
            dx="0"
            dy="14"
            flood-color="#1E1B4B"
            flood-opacity="0.1"
            stdDeviation="14"
          />
        </filter>
        <filter
          id="kmp-float-shadow"
          color-interpolation-filters="sRGB"
          filterUnits="userSpaceOnUse"
          height="160"
          width="190"
          x="-20"
          y="-20"
        >
          <feDropShadow
            dx="0"
            dy="10"
            flood-color="#1E1B4B"
            flood-opacity="0.12"
            stdDeviation="10"
          />
        </filter>
        <pattern
          id="kmp-dot-grid"
          height="18"
          patternUnits="userSpaceOnUse"
          width="18"
        >
          <circle
            class="fill-indigo-500/20 dark:fill-indigo-400/20"
            cx="2"
            cy="2"
            r="1.2"
          />
        </pattern>
      </defs>

      <!-- 背景光晕与点阵 -->
      <ellipse
        class="kmp-hero-pulse"
        cx="220"
        cy="158"
        fill="url(#kmp-hero-glow)"
        rx="190"
        ry="128"
      />
      <rect
        fill="url(#kmp-dot-grid)"
        height="196"
        opacity="0.75"
        rx="20"
        width="332"
        x="54"
        y="52"
      />

      <!-- 多校区协同连线（流动虚线） -->
      <path
        class="kmp-flow-line stroke-indigo-500/45 dark:stroke-indigo-400/45"
        d="M118 96 C 142 96, 150 116, 174 116"
        stroke-dasharray="4 5"
        stroke-linecap="round"
        stroke-width="1.8"
      />
      <path
        class="kmp-flow-line-reverse stroke-violet-500/45 dark:stroke-violet-400/45"
        d="M326 102 C 306 102, 298 118, 280 118"
        stroke-dasharray="4 5"
        stroke-linecap="round"
        stroke-width="1.8"
      />
      <path
        class="kmp-flow-line stroke-emerald-500/45 dark:stroke-emerald-400/45"
        d="M286 218 C 304 218, 308 206, 326 206"
        stroke-dasharray="4 5"
        stroke-linecap="round"
        stroke-width="1.8"
      />

      <!-- 中央主工作台卡片：教务课表与班级总览 -->
      <g class="kmp-float-main" filter="url(#kmp-card-shadow)">
        <rect
          class="fill-white stroke-slate-200/90 dark:fill-[#151722] dark:stroke-slate-700/80"
          height="176"
          rx="16"
          stroke-width="1.2"
          width="256"
          x="92"
          y="64"
        />

        <!-- 顶栏 -->
        <rect
          class="fill-slate-50 dark:fill-[#1C1F2E]"
          height="32"
          rx="16"
          width="256"
          x="92"
          y="64"
        />
        <rect
          class="fill-slate-50 dark:fill-[#1C1F2E]"
          height="14"
          width="256"
          x="92"
          y="82"
        />
        <line
          class="stroke-slate-200/80 dark:stroke-slate-700/70"
          stroke-width="1"
          x1="92"
          x2="348"
          y1="96"
          y2="96"
        />

        <!-- 窗口三点与校区标签 -->
        <circle cx="109" cy="80" fill="#CBD5E1" r="3.2" />
        <circle cx="120" cy="80" fill="#CBD5E1" r="3.2" />
        <circle cx="131" cy="80" fill="#CBD5E1" r="3.2" />
        <rect
          class="fill-indigo-500/12 dark:fill-indigo-400/20"
          height="14"
          rx="7"
          width="74"
          x="260"
          y="73"
        />
        <circle cx="270" cy="80" fill="#4F46E5" r="3" />
        <rect
          class="fill-indigo-600/70 dark:fill-indigo-300/80"
          height="4.5"
          rx="2.25"
          width="46"
          x="278"
          y="77.75"
        />

        <!-- 左侧轻量导航栏 -->
        <rect
          class="fill-slate-100/80 dark:fill-[#191C2A]"
          height="143"
          rx="0"
          width="44"
          x="92.5"
          y="96.5"
        />
        <rect
          fill="url(#kmp-indigo-grad)"
          height="20"
          rx="6"
          width="26"
          x="101.5"
          y="108"
        />
        <rect
          class="fill-slate-300/80 dark:fill-slate-600/80"
          height="12"
          rx="4"
          width="26"
          x="101.5"
          y="138"
        />
        <rect
          class="fill-slate-300/60 dark:fill-slate-700/80"
          height="12"
          rx="4"
          width="26"
          x="101.5"
          y="158"
        />
        <rect
          class="fill-slate-300/60 dark:fill-slate-700/80"
          height="12"
          rx="4"
          width="26"
          x="101.5"
          y="178"
        />

        <!-- 右侧教务排课网格 -->
        <rect
          class="fill-slate-200/80 dark:fill-slate-700/70"
          height="6"
          rx="3"
          width="58"
          x="148"
          y="109"
        />
        <rect
          class="fill-slate-100 dark:fill-slate-800/80"
          height="6"
          rx="3"
          width="32"
          x="304"
          y="109"
        />

        <!-- 课表卡片 1 -->
        <rect
          class="kmp-tile-1 fill-indigo-50 stroke-indigo-200/90 dark:fill-indigo-500/15 dark:stroke-indigo-400/35"
          height="34"
          rx="8"
          stroke-width="1"
          width="88"
          x="148"
          y="124"
        />
        <rect fill="#4F46E5" height="20" rx="2" width="3.5" x="155" y="131" />
        <rect
          class="fill-indigo-600/80 dark:fill-indigo-300/85"
          height="5"
          rx="2.5"
          width="46"
          x="164"
          y="133"
        />
        <rect
          class="fill-indigo-400/55 dark:fill-indigo-400/45"
          height="4"
          rx="2"
          width="34"
          x="164"
          y="143"
        />

        <!-- 课表卡片 2 -->
        <rect
          class="kmp-tile-2 fill-emerald-50 stroke-emerald-200/90 dark:fill-emerald-500/15 dark:stroke-emerald-400/35"
          height="34"
          rx="8"
          stroke-width="1"
          width="92"
          x="244"
          y="124"
        />
        <rect fill="#10B981" height="20" rx="2" width="3.5" x="251" y="131" />
        <rect
          class="fill-emerald-600/80 dark:fill-emerald-300/85"
          height="5"
          rx="2.5"
          width="52"
          x="260"
          y="133"
        />
        <rect
          class="fill-emerald-400/55 dark:fill-emerald-400/45"
          height="4"
          rx="2"
          width="36"
          x="260"
          y="143"
        />

        <!-- 课表卡片 3 -->
        <rect
          class="kmp-tile-3 fill-amber-50 stroke-amber-200/90 dark:fill-amber-500/15 dark:stroke-amber-400/35"
          height="34"
          rx="8"
          stroke-width="1"
          width="116"
          x="148"
          y="166"
        />
        <rect fill="#F59E0B" height="20" rx="2" width="3.5" x="155" y="173" />
        <rect
          class="fill-amber-600/80 dark:fill-amber-300/85"
          height="5"
          rx="2.5"
          width="68"
          x="164"
          y="175"
        />
        <rect
          class="fill-amber-400/55 dark:fill-amber-400/45"
          height="4"
          rx="2"
          width="44"
          x="164"
          y="185"
        />

        <!-- 课表卡片 4 -->
        <rect
          class="fill-violet-50 stroke-violet-200/90 dark:fill-violet-500/15 dark:stroke-violet-400/35"
          height="34"
          rx="8"
          stroke-width="1"
          width="64"
          x="272"
          y="166"
        />
        <rect fill="#8B5CF6" height="20" rx="2" width="3.5" x="279" y="173" />
        <rect
          class="fill-violet-600/80 dark:fill-violet-300/85"
          height="5"
          rx="2.5"
          width="38"
          x="288"
          y="175"
        />
        <rect
          class="fill-violet-400/55 dark:fill-violet-400/45"
          height="4"
          rx="2"
          width="24"
          x="288"
          y="185"
        />

        <!-- 底部状态进度条 -->
        <rect
          class="fill-slate-100 dark:fill-slate-800"
          height="16"
          rx="6"
          width="188"
          x="148"
          y="210"
        />
        <rect
          fill="url(#kmp-indigo-grad)"
          height="8"
          rx="4"
          width="116"
          x="152"
          y="214"
        />
        <circle cx="322" cy="218" fill="#10B981" r="3.5" />
      </g>

      <!-- 左上浮卡：考勤出勤率环 -->
      <g transform="translate(20, 40)">
        <g class="kmp-float-a">
          <g filter="url(#kmp-float-shadow)">
            <rect
              class="fill-white/95 stroke-slate-200/90 dark:fill-[#181B29]/95 dark:stroke-slate-700/80"
              height="86"
              rx="14"
              stroke-width="1.2"
              width="108"
              x="0"
              y="0"
            />
          </g>
          <!-- 出勤率圆环 -->
          <circle
            class="stroke-slate-100 dark:stroke-slate-700/70"
            cx="34"
            cy="43"
            r="20"
            stroke-width="5.5"
          />
          <circle
            class="kmp-ring-arc"
            cx="34"
            cy="43"
            r="20"
            stroke="url(#kmp-emerald-grad)"
            stroke-dasharray="116 126"
            stroke-linecap="round"
            stroke-width="5.5"
            transform="rotate(-90 34 43)"
          />
          <!-- 勾选图标 -->
          <path
            d="M27.5 43.2L32 47.7L41 38.5"
            stroke="#10B981"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="2.4"
          />
          <!-- 右侧指标条 -->
          <rect
            class="fill-slate-700/80 dark:fill-slate-200/85"
            height="6"
            rx="3"
            width="34"
            x="62"
            y="27"
          />
          <rect
            class="fill-emerald-500/35 dark:fill-emerald-400/35"
            height="5"
            rx="2.5"
            width="26"
            x="62"
            y="39"
          />
          <!-- 头像点 -->
          <circle cx="67" cy="57" fill="#6366F1" r="5" />
          <circle
            class="stroke-white dark:stroke-[#181B29]"
            cx="75"
            cy="57"
            fill="#10B981"
            r="5"
            stroke-width="1.5"
          />
          <circle
            class="stroke-white dark:stroke-[#181B29]"
            cx="83"
            cy="57"
            fill="#F59E0B"
            r="5"
            stroke-width="1.5"
          />
        </g>
      </g>

      <!-- 右上浮卡：多校区实时同步徽标 -->
      <g transform="translate(312, 34)">
        <g class="kmp-float-b">
          <g filter="url(#kmp-float-shadow)">
            <rect
              class="fill-white/95 stroke-slate-200/90 dark:fill-[#181B29]/95 dark:stroke-slate-700/80"
              height="58"
              rx="14"
              stroke-width="1.2"
              width="106"
              x="0"
              y="0"
            />
          </g>
          <rect
            fill="url(#kmp-indigo-grad)"
            height="30"
            rx="9"
            width="30"
            x="14"
            y="14"
          />
          <!-- 多校区节点图标 -->
          <circle cx="29" cy="23" fill="#FFFFFF" r="2.8" />
          <circle cx="22.5" cy="34.5" fill="#C7D2FE" r="2.6" />
          <circle cx="35.5" cy="34.5" fill="#C7D2FE" r="2.6" />
          <path
            d="M29 25.8V29.5M29 29.5L24.5 32.5M29 29.5L33.5 32.5"
            stroke="#FFFFFF"
            stroke-linecap="round"
            stroke-width="1.5"
          />
          <rect
            class="fill-slate-700/80 dark:fill-slate-200/85"
            height="5.5"
            rx="2.75"
            width="40"
            x="52"
            y="20"
          />
          <rect
            class="fill-indigo-500/35 dark:fill-indigo-400/40"
            height="4.5"
            rx="2.25"
            width="28"
            x="52"
            y="31"
          />
          <circle class="kmp-beacon" cx="92" cy="14" fill="#10B981" r="4" />
        </g>
      </g>

      <!-- 右下浮卡：财务账单趋势柱状图 -->
      <g transform="translate(296, 178)">
        <g class="kmp-float-c">
          <g filter="url(#kmp-float-shadow)">
            <rect
              class="fill-white/95 stroke-slate-200/90 dark:fill-[#181B29]/95 dark:stroke-slate-700/80"
              height="96"
              rx="14"
              stroke-width="1.2"
              width="124"
              x="0"
              y="0"
            />
          </g>
          <rect
            class="fill-slate-700/80 dark:fill-slate-200/85"
            height="5.5"
            rx="2.75"
            width="44"
            x="14"
            y="14"
          />
          <rect
            class="fill-emerald-500/15 dark:fill-emerald-400/20"
            height="14"
            rx="7"
            width="34"
            x="76"
            y="10"
          />
          <path
            d="M84 19L89 14.5L93 17.5L101 13"
            stroke="#10B981"
            stroke-linecap="round"
            stroke-linejoin="round"
            stroke-width="1.8"
          />

          <!-- 柱状图 -->
          <rect
            class="fill-indigo-200/80 dark:fill-indigo-500/30"
            height="22"
            rx="4"
            width="12"
            x="16"
            y="60"
          />
          <rect
            class="fill-indigo-300/85 dark:fill-indigo-500/45"
            height="32"
            rx="4"
            width="12"
            x="35"
            y="50"
          />
          <rect
            class="fill-indigo-400/90 dark:fill-indigo-400/60"
            height="26"
            rx="4"
            width="12"
            x="54"
            y="56"
          />
          <rect
            fill="url(#kmp-bar-grad)"
            height="42"
            rx="4"
            width="12"
            x="73"
            y="40"
          />
          <rect
            class="kmp-bar-grow"
            fill="url(#kmp-indigo-grad)"
            height="48"
            rx="4"
            width="12"
            x="92"
            y="34"
          />
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped>
.kmp-float-main {
  animation: kmp-float-main 6s ease-in-out infinite;
}

.kmp-float-a {
  animation: kmp-float-sub 5.2s ease-in-out infinite;
}

.kmp-float-b {
  animation: kmp-float-sub 5.8s ease-in-out 0.7s infinite;
}

.kmp-float-c {
  animation: kmp-float-sub 6.4s ease-in-out 1.2s infinite;
}

.kmp-hero-pulse {
  transform-origin: 220px 158px;
  animation: kmp-pulse 7s ease-in-out infinite;
}

.kmp-flow-line {
  animation: kmp-dash-flow 3.2s linear infinite;
}

.kmp-flow-line-reverse {
  animation: kmp-dash-flow 3.2s linear infinite reverse;
}

.kmp-beacon {
  transform-origin: 92px 14px;
  animation: kmp-beacon 2.6s ease-in-out infinite;
}

@keyframes kmp-float-main {
  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-6px);
  }
}

@keyframes kmp-float-sub {
  0%,
  100% {
    transform: translateY(0);
  }

  50% {
    transform: translateY(-9px);
  }
}

@keyframes kmp-pulse {
  0%,
  100% {
    opacity: 0.85;
    transform: scale(1);
  }

  50% {
    opacity: 1;
    transform: scale(1.04);
  }
}

@keyframes kmp-dash-flow {
  from {
    stroke-dashoffset: 18;
  }

  to {
    stroke-dashoffset: 0;
  }
}

@keyframes kmp-beacon {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }

  50% {
    opacity: 0.45;
    transform: scale(1.25);
  }
}

@media (prefers-reduced-motion: reduce) {
  .kmp-float-main,
  .kmp-float-a,
  .kmp-float-b,
  .kmp-float-c,
  .kmp-hero-pulse,
  .kmp-flow-line,
  .kmp-flow-line-reverse,
  .kmp-beacon {
    animation: none;
  }
}
</style>
