// @vitest-environment happy-dom
import type { Component } from 'vue';

import { createApp, defineComponent, h } from 'vue';

import { describe, expect, it, vi } from 'vitest';

const { mockDarkAlgorithm, mockDefaultAlgorithm } = vi.hoisted(() => ({
  mockDarkAlgorithm: vi.fn(),
  mockDefaultAlgorithm: vi.fn(),
}));

vi.mock('antdv-next', () => ({
  Button: defineComponent({
    name: 'Button',
    props: ['size', 'type'],
    setup(_props, { attrs, slots }) {
      return () => h('button', { type: 'button', ...attrs }, slots.default?.());
    },
  }),
  theme: {
    darkAlgorithm: mockDarkAlgorithm,
    defaultAlgorithm: mockDefaultAlgorithm,
  },
}));

import { theme } from 'antdv-next';

import {
  createKmpAntdTheme,
  KMP_UI2_DARK_SURFACES,
  KMP_UI2_LIGHT_SURFACES,
} from '#/ui2/antd-theme';
import KmpMetricStrip from '#/ui2/components/KmpMetricStrip.vue';
import KmpPageHeader from '#/ui2/components/KmpPageHeader.vue';
import KmpStatePlaceholder from '#/ui2/components/KmpStatePlaceholder.vue';
import KmpStatusPill from '#/ui2/components/KmpStatusPill.vue';

function mountComponent(
  component: Component,
  props: Record<string, unknown>,
  slots?: Record<string, () => unknown>,
) {
  const host = document.createElement('div');
  const app = createApp({
    render: () => h(component, props, slots),
  });
  app.mount(host);
  return {
    host,
    unmount: () => app.unmount(),
  };
}

describe('ui2 foundation tokens and components', () => {
  it('builds light antdv-next theme tokens with calm indigo primary', () => {
    const lightTheme = createKmpAntdTheme(false);

    expect(lightTheme.algorithm).toEqual([theme.defaultAlgorithm]);
    expect(lightTheme.token?.colorPrimary).toBe('#4F46E5');
    expect(lightTheme.token?.borderRadius).toBe(6);
    expect(lightTheme.token?.colorBgLayout).toBe(
      KMP_UI2_LIGHT_SURFACES.sidebar,
    );
    expect(lightTheme.token?.colorBgBase).toBe(KMP_UI2_LIGHT_SURFACES.canvas);
    expect(lightTheme.token?.colorBgElevated).toBe(
      KMP_UI2_LIGHT_SURFACES.elevated,
    );
    expect(lightTheme.components?.Table).toBeDefined();
    expect(lightTheme.components?.DatePicker).toBeDefined();
    expect(lightTheme.components?.Drawer).toBeDefined();
  });

  it('builds 3-tier dark antdv-next theme tokens and surface hierarchy', () => {
    const darkTheme = createKmpAntdTheme(true);

    expect(darkTheme.algorithm).toEqual([theme.darkAlgorithm]);
    expect(darkTheme.token?.colorPrimary).toBe('#6366F1');
    expect(darkTheme.token?.colorBgLayout).toBe('#0B0D12');
    expect(darkTheme.token?.colorBgBase).toBe('#0F1219');
    expect(darkTheme.token?.colorBgElevated).toBe('#161B26');
    expect(darkTheme.token?.colorBgContainer).toBe(
      KMP_UI2_DARK_SURFACES.elevated,
    );
  });

  it('renders semantic tone classes and label in status pill', () => {
    const tones = ['success', 'info', 'warning', 'danger', 'neutral'] as const;

    for (const tone of tones) {
      const { host, unmount } = mountComponent(KmpStatusPill, {
        label: `状态-${tone}`,
        tone,
      });
      const pill = host.querySelector('[data-testid="kmp-status-pill"]');
      expect(pill).not.toBeNull();
      expect(pill?.classList.contains(`kmp-status-pill--${tone}`)).toBe(true);
      expect(pill?.textContent?.trim()).toBe(`状态-${tone}`);
      unmount();
    }
  });

  it('renders metric strip items with tabular numerals class', () => {
    const { host, unmount } = mountComponent(KmpMetricStrip, {
      items: [
        {
          key: 'total',
          label: '本月实收',
          sub: '较上月 +6.4%',
          tone: 'success',
          value: '¥148,600.00',
        },
        {
          key: 'pending',
          label: '待复核',
          tone: 'warning',
          value: 2,
        },
      ],
    });

    const strip = host.querySelector('[data-testid="kmp-metric-strip"]');
    expect(strip).not.toBeNull();
    const tabularNodes = host.querySelectorAll('.kmp-tabular');
    expect(tabularNodes.length).toBeGreaterThanOrEqual(2);
    expect(host.textContent).toContain('¥148,600.00');
    expect(host.textContent).toContain('待复核');
    unmount();
  });

  it('renders all five state placeholder modes and emits action on click', () => {
    const modes = ['loading', 'empty', 'nomatch', 'error', 'readonly'] as const;

    for (const mode of modes) {
      const onAction = vi.fn();
      const { host, unmount } = mountComponent(KmpStatePlaceholder, {
        actionText: mode === 'loading' ? undefined : '重试操作',
        mode,
        onAction,
      });

      const root = host.querySelector('[data-testid="kmp-state-placeholder"]');
      expect(root?.getAttribute('data-mode')).toBe(mode);

      if (mode === 'loading') {
        expect(
          host.querySelector('.kmp-state-placeholder__skeleton'),
        ).not.toBeNull();
      } else {
        const btn = host.querySelector(
          '[data-testid="kmp-state-placeholder-action"]',
        ) as HTMLButtonElement | null;
        expect(btn).not.toBeNull();
        btn?.click();
        expect(onAction).toHaveBeenCalledTimes(1);
      }
      unmount();
    }
  });

  it('renders page header title, campus badge, and actions slot', () => {
    const { host, unmount } = mountComponent(
      KmpPageHeader,
      {
        badge: '阳光总园',
        subtitle: '按月核对收费记录',
        title: '费用记录',
      },
      {
        actions: () => h('button', { type: 'button' }, '发起收费'),
      },
    );

    expect(host.querySelector('[data-testid="kmp-page-header"]')).not.toBeNull();
    expect(host.querySelector('h1')?.textContent?.trim()).toBe('费用记录');
    expect(
      host.querySelector('[data-testid="kmp-page-header-badge"]')?.textContent?.trim(),
    ).toBe('阳光总园');
    expect(
      host.querySelector('[data-testid="kmp-page-header-actions"]')?.textContent?.trim(),
    ).toBe('发起收费');
    unmount();
  });
});
