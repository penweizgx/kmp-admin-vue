/* eslint-disable vue/one-component-per-file -- 测试使用轻量替身隔离组件库，断言业务请求时序。 */
import { createApp, h, nextTick, ref } from 'vue';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({ list: vi.fn(), allowed: { value: true } }));
vi.mock('#/api/enrollment', () => ({
  listGuardianContactsApi: fake.list,
  removeGuardianContactApi: vi.fn(),
}));
vi.mock('#/locales', () => ({ $t: (key: string) => key }));
vi.mock('./guardian-contact-modal.vue', () => ({
  default: { render: () => null },
}));
vi.mock('../../composables/useEnrollmentAccess', async () => {
  const { computed, ref } = await import('vue');
  return {
    useEnrollmentAccess: () => ({
      canReadStudent: computed(() => fake.allowed.value),
      canManageGuardian: ref(false),
    }),
  };
});
vi.mock('antdv-next', async () => {
  const { defineComponent, h } = await import('vue');
  const container = defineComponent({
    setup:
      (_props, { slots }) =>
      () =>
        h('div', slots.default?.()),
  });
  return {
    Alert: defineComponent({
      props: { message: { type: String, default: '' } },
      setup: (props) => () => h('div', String(props.message)),
    }),
    Button: container,
    Card: container,
    Empty: { render: () => null },
    Modal: { render: () => null },
    Space: container,
    Spin: container,
    Tooltip: container,
    message: { success: vi.fn() },
    Table: defineComponent({
      props: { dataSource: { type: Array, default: () => [] } },
      setup: (props) => () => h('div', JSON.stringify(props.dataSource)),
    }),
  };
});

import GuardianContactsCard from './guardian-contacts-card.vue';

function deferred() {
  let resolve!: (value: {
    items: Array<{ contactId: string; name: string }>;
  }) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<{
    items: Array<{ contactId: string; name: string }>;
  }>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
let app: ReturnType<typeof createApp>;
let host: HTMLDivElement;
const studentId = ref('a');
async function flush() {
  await Promise.resolve();
  await Promise.resolve();
  await nextTick();
}
beforeEach(() => {
  fake.list.mockReset();
  fake.allowed = ref(true);
  studentId.value = 'a';
  host = document.createElement('div');
  document.body.append(host);
});
afterEach(() => {
  app.unmount();
  host.remove();
});
function mount() {
  app = createApp({
    setup: () => () => h(GuardianContactsCard, { studentId: studentId.value }),
  });
  app.mount(host);
}

describe('学生联系人请求隔离', () => {
  it('切换学生后，旧学生响应不能覆盖新学生联系人', async () => {
    const old = deferred();
    const latest = deferred();
    fake.list
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(latest.promise);
    mount();
    studentId.value = 'b';
    await nextTick();
    latest.resolve({ items: [{ contactId: 'b', name: 'guardian-b' }] });
    await flush();
    old.resolve({ items: [{ contactId: 'a', name: 'guardian-a' }] });
    await flush();
    expect(host.textContent).toContain('guardian-b');
    expect(host.textContent).not.toContain('guardian-a');
  });

  it('切换学生后的旧失败不能覆盖新学生成功结果', async () => {
    const old = deferred();
    fake.list.mockReturnValueOnce(old.promise).mockResolvedValueOnce({
      items: [{ contactId: 'b', name: 'guardian-b' }],
    });
    mount();
    studentId.value = 'b';
    await nextTick();
    await flush();
    old.reject(new Error('old failed'));
    await flush();
    expect(host.textContent).toContain('guardian-b');
    expect(host.textContent).not.toContain(
      'page.enrollment.guardian.loadFailed',
    );
  });

  it('撤销权限后在途结果不能重新显示联系人', async () => {
    const old = deferred();
    fake.list.mockReturnValueOnce(old.promise);
    mount();
    fake.allowed.value = false;
    await nextTick();
    old.resolve({ items: [{ contactId: 'a', name: 'guardian-a' }] });
    await flush();
    expect(fake.list).toHaveBeenCalledTimes(1);
    expect(host.textContent).not.toContain('guardian-a');
  });
});
