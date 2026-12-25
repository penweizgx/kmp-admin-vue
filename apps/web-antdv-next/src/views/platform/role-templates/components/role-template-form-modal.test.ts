import type { PermissionResource } from '#/api/permission-utils';

import { createApp, nextTick } from 'vue';

import { afterEach, describe, expect, it, vi } from 'vitest';

/**
 * 只把 `antdv-next` 的**桶入口**换成按需子模块，组件本身仍是真实的 Checkbox /
 * CheckboxGroup（缺陷就在 CheckboxGroup 内部，不能替换掉）。
 *
 * 为什么必须换：桶入口会连带加载 `@v-c/picker`，而后者的 `dist/generate/dayjs.js`
 * 用了无扩展名的 `dayjs/plugin/advancedFormat` 导入；根 `vitest.config.ts` 未内联
 * node_modules，Node ESM 解析这条路径直接报
 * `Cannot find module ... dayjs/plugin/advancedFormat`，整个用例文件都加载不了。
 */
vi.mock('antdv-next', async () => {
  // 走 `node_modules/antdv-next/dist/<组件>/index.js` 的真实文件路径：包 `exports`
  // 只映射 `./dist/*` 一层，`antdv-next/dist/checkbox` 这类子路径 Node 解析不到。
  const load = (name: string) =>
    import(
      /* @vite-ignore */ `../../../../../node_modules/antdv-next/dist/${name}/index.js`
    );
  const [
    alert,
    button,
    checkbox,
    form,
    input,
    modal,
    select,
    space,
    switchModule,
    tag,
    tooltip,
  ] = await Promise.all([
    load('alert'),
    load('button'),
    load('checkbox'),
    load('form'),
    load('input'),
    load('modal'),
    load('select'),
    load('space'),
    load('switch'),
    load('tag'),
    load('tooltip'),
  ]);
  return {
    Alert: alert.default,
    Button: button.default,
    Checkbox: checkbox.default,
    CheckboxGroup: checkbox.CheckboxGroup,
    Form: form.default,
    FormItem: form.FormItem,
    Input: input.default,
    Modal: modal.default,
    Select: select.default,
    Space: space.default,
    Switch: switchModule.default,
    Tag: tag.default,
    Tooltip: tooltip.default,
  };
});

import RoleTemplateFormModal from './role-template-form-modal.vue';

/**
 * 勾选缺陷回归用例：跨分组连续勾选不得互相清除
 *
 * 背景：antdv-next 的 `CheckboxGroup.toggleOption` 在发出新值时，会用**本组自己**
 * 的 `registeredValues` 过滤整个 v-model 数组
 * （`newValue.filter((val) => registeredValues.value.includes(val))`）。
 * 因此「每个分组各渲染一个 CheckboxGroup 共用 `form.resourceCodes`」时，
 * 勾 B 组会把 A 组已勾的码过滤掉，反之亦然。
 *
 * 防回归点：整个权限码区域只允许有**一个** CheckboxGroup，
 * 分组标题只是组内普通子节点。本用例只断言 DOM 勾选状态（不提交表单）：
 * 依次勾选两个不同分组的码后，两个都必须是选中态。
 */

function resource(
  partial: Partial<PermissionResource> & { code: string },
): PermissionResource {
  return {
    type: 'MENU',
    parentCode: null,
    name: partial.code,
    icon: null,
    route: null,
    component: null,
    visible: true,
    sort: 0,
    permissionCode: null,
    tier: 'TENANT',
    ...partial,
  };
}

/** 两个顶层分组：系统管理 / 考勤管理（各有一个可勾选权限码） */
const resources: PermissionResource[] = [
  resource({ code: 'sys', type: 'DIRECTORY', name: '系统管理' }),
  resource({
    code: 'sys.user',
    parentCode: 'sys',
    name: '用户查看',
    permissionCode: 'identity:user:read',
  }),
  resource({ code: 'attendance', type: 'DIRECTORY', name: '考勤管理' }),
  resource({
    code: 'attendance.rollcall',
    parentCode: 'attendance',
    name: '点名查看',
    permissionCode: 'attendance:rollcall:read',
  }),
];

/** 组件卸载后清理挂载点与 Teleport 到 body 的弹窗节点，避免用例之间互相污染。 */
let cleanup: (() => void) | null = null;

afterEach(() => {
  cleanup?.();
  cleanup = null;
});

async function flush() {
  await nextTick();
  await nextTick();
}

/** antdv-next 的 checkbox 输入框不带 value 属性，只能按所在 label 的文案定位。 */
function checkboxInput(label: string): HTMLInputElement {
  const wrappers = [
    ...document.body.querySelectorAll<HTMLLabelElement>('label'),
  ];
  const wrapper = wrappers.find((el) => el.textContent?.includes(label));
  const input = wrapper?.querySelector<HTMLInputElement>(
    'input[type="checkbox"]',
  );
  if (!input) throw new Error(`找不到权限码勾选框：${label}`);
  return input;
}

/**
 * 模拟用户点击勾选框：happy-dom 的 `click()` 对 checkbox 的原生勾选/change 行为
 * 并不稳定，这里直接写 `checked` 再派发 `change`——vc-checkbox 的 handleChange
 * 正是读 `e.target.checked` 后调用 `CheckboxGroup.toggleOption`。
 */
async function toggle(input: HTMLInputElement) {
  input.checked = !input.checked;
  input.dispatchEvent(new Event('change', { bubbles: true }));
  await flush();
}

async function mountModal() {
  const container = document.createElement('div');
  document.body.append(container);
  const app = createApp(RoleTemplateFormModal, {
    catalogFailed: false,
    errorMessage: null,
    mode: 'create',
    open: true,
    resources,
    submitting: false,
    template: null,
  });
  app.mount(container);
  await flush();
  cleanup = () => {
    app.unmount();
    container.remove();
  };
  return container;
}

describe('基础角色弹窗权限码勾选', () => {
  it('跨分组连续勾选时先前勾选的码不会被清除', async () => {
    await mountModal();

    const sysInput = checkboxInput('用户查看');
    const attendanceInput = checkboxInput('点名查看');

    await toggle(sysInput);
    expect(sysInput.checked).toBe(true);

    // 旧实现（每分组一个 CheckboxGroup）在这一步会把 identity:user:read 过滤掉
    await toggle(attendanceInput);
    expect(attendanceInput.checked).toBe(true);
    expect(sysInput.checked).toBe(true);

    // 反向再取消一个：另一个分组的勾选同样不能被连带影响
    await toggle(attendanceInput);
    expect(attendanceInput.checked).toBe(false);
    expect(sysInput.checked).toBe(true);
  });
});
