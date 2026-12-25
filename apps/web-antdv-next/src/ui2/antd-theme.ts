import type { ThemeConfig } from 'antdv-next';

import { theme } from 'antdv-next';

export const KMP_UI2_LIGHT_SURFACES = {
  canvas: '#FFFFFF',
  elevated: '#FFFFFF',
  sidebar: '#F6F8FA',
  subtle: '#F8FAFC',
} as const;

export const KMP_UI2_DARK_SURFACES = {
  canvas: '#0F1219',
  elevated: '#161B26',
  sidebar: '#0B0D12',
  subtle: '#131823',
} as const;

/**
 * Create the Direction A (专业清晰流) antdv-next ThemeConfig for Light or 3-tier Dark mode.
 */
export function createKmpAntdTheme(isDark: boolean): ThemeConfig {
  const surfaces = isDark ? KMP_UI2_DARK_SURFACES : KMP_UI2_LIGHT_SURFACES;
  const colorPrimary = isDark ? '#6366F1' : '#4F46E5';
  const colorPrimaryHover = isDark ? '#818CF8' : '#4338CA';
  const colorBorder = isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB';
  const colorBorderSecondary = isDark
    ? 'rgba(255, 255, 255, 0.055)'
    : '#EEF0F3';

  return {
    algorithm: [isDark ? theme.darkAlgorithm : theme.defaultAlgorithm],
    components: {
      Button: {
        borderRadius: 6,
        controlHeight: 32,
        defaultBg: surfaces.elevated,
        defaultBorderColor: isDark ? 'rgba(255, 255, 255, 0.14)' : '#D1D5DB',
        fontWeight: 500,
        primaryShadow: 'none',
      },
      Card: {
        borderRadiusLG: 8,
        colorBgContainer: surfaces.elevated,
        colorBorderSecondary: colorBorder,
      },
      DatePicker: {
        borderRadius: 6,
        colorBgContainer: surfaces.elevated,
        colorBgElevated: surfaces.elevated,
        controlHeight: 32,
      },
      Drawer: {
        colorBgElevated: surfaces.elevated,
        paddingLG: 20,
      },
      Input: {
        borderRadius: 6,
        colorBgContainer: surfaces.elevated,
        controlHeight: 32,
      },
      Modal: {
        borderRadiusLG: 10,
        colorBgElevated: surfaces.elevated,
        contentBg: surfaces.elevated,
        headerBg: surfaces.elevated,
      },
      Select: {
        borderRadius: 6,
        colorBgContainer: surfaces.elevated,
        colorBgElevated: surfaces.elevated,
        controlHeight: 32,
        optionSelectedBg: isDark
          ? 'rgba(99, 102, 241, 0.16)'
          : 'rgba(79, 70, 229, 0.085)',
      },
      Table: {
        borderColor: colorBorderSecondary,
        cellPaddingBlock: 10,
        cellPaddingInline: 14,
        colorBgContainer: surfaces.canvas,
        headerBg: surfaces.subtle,
        headerColor: '#6B7280',
        headerSplitColor: 'transparent',
        rowHoverBg: isDark ? '#1A202E' : '#F3F5F8',
      },
      Tabs: {
        inkBarColor: colorPrimary,
        itemActiveColor: colorPrimary,
        itemColor: isDark ? '#9CA3AF' : '#4B5563',
        itemHoverColor: isDark ? '#F3F4F6' : '#111827',
        itemSelectedColor: isDark ? '#F3F4F6' : '#111827',
      },
      Tag: {
        borderRadiusSM: 9999,
      },
    },
    token: {
      borderRadius: 6,
      borderRadiusLG: 8,
      borderRadiusSM: 4,
      colorBgBase: surfaces.canvas,
      colorBgContainer: surfaces.elevated,
      colorBgElevated: surfaces.elevated,
      colorBgLayout: surfaces.sidebar,
      colorBorder,
      colorBorderSecondary,
      colorError: '#EF4444',
      colorInfo: colorPrimary,
      colorLink: colorPrimary,
      colorLinkHover: colorPrimaryHover,
      colorPrimary,
      colorPrimaryHover,
      colorSuccess: '#10B981',
      colorText: isDark ? '#F3F4F6' : '#111827',
      colorTextSecondary: isDark ? '#9CA3AF' : '#4B5563',
      colorTextTertiary: '#6B7280',
      colorWarning: '#F59E0B',
      controlHeight: 32,
      fontFamily:
        "-apple-system, BlinkMacSystemFont, 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', 'Inter', 'Helvetica Neue', Arial, sans-serif",
      fontSize: 13.5,
      wireframe: false,
    },
  };
}
