import { defineOverridesPreferences } from '@vben/preferences';

import { WORKSPACE_PATH } from './router/workspace-paths';

/** Inline KMP Indigo geometric monogram SVG data URI (zero external CDN dependency) */
const KMP_LOGO_SVG_DATA_URI = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none">' +
    '<rect width="32" height="32" rx="8" fill="#4F46E5"/>' +
    '<path d="M9.5 8.5h3v6.2l6.1-6.2h3.9l-6.4 6.6 6.8 8.4h-3.9l-5.2-6.5-1.3 1.3v5.2h-3v-15z" fill="#FFFFFF"/>' +
    '</svg>',
)}`;

/**
 * @description 项目配置文件（KMP UI 2.0 方向 A · 专业清晰流）
 * 只需要覆盖项目中的一部分配置，不需要的配置不用覆盖，会自动使用默认配置
 * !!! 更改配置后请清空缓存，否则可能不生效
 */
export const overridesPreferences = defineOverridesPreferences({
  // overrides
  app: {
    defaultAvatar: '',
    defaultHomePath: WORKSPACE_PATH,
    enableCopyPreferences: false,
    enablePreferences: false,
    name: import.meta.env.VITE_APP_TITLE,
    /**
     * 开启令牌自动续期
     *
     * 后端 accessToken 只有 **15 分钟**，且刷新是**轮换式**（旧 refreshToken 立即失效）。
     * 不开启的话，用户每 15 分钟就会被踢回登录页。
     */
    enableRefreshToken: true,
  },
  copyright: {
    companyName: '',
    companySiteLink: '',
    enable: false,
    icp: '',
    icpLink: '',
  },
  header: {
    height: 48,
  },
  logo: {
    source: KMP_LOGO_SVG_DATA_URI,
  },
  sidebar: {
    collapsedButton: false,
    fixedButton: false,
    width: 232,
  },
  tabbar: {
    enable: false,
    keepAlive: true,
  },
  theme: {
    colorPrimary: 'hsl(243 75% 59%)',
    fontSize: 14,
    mode: 'light',
    radius: '0.375',
  },
  widget: {
    fullscreen: false,
    globalSearch: false,
    languageToggle: false,
    lockScreen: false,
    logoutButtonPosition: 'user-dropdown',
    notification: false,
    refresh: false,
    sidebarToggle: false,
    themeToggle: false,
    timezone: false,
  },
});
