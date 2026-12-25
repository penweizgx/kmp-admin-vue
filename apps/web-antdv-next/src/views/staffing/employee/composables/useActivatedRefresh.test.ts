/* eslint-disable vue/one-component-per-file -- 用例要在同一个文件里搭"页面 + 包装层 + 详情 + 壳"，拆文件反而看不清时序 */
import type { App, Component } from 'vue';
import type { Router } from 'vue-router';

import { createApp, defineComponent, h, KeepAlive, nextTick, ref } from 'vue';
import { createMemoryHistory, createRouter, RouterView } from 'vue-router';

import { describe, expect, it } from 'vitest';

import { useActivatedRefresh } from './useActivatedRefresh';

/**
 * `useActivatedRefresh` 的行为用例。
 *
 * ## 为什么用真组件 + 真 `KeepAlive` + 真 `router`，而不是 mock 掉生命周期
 *
 * 本次要证的不是"某个函数被调了几次"，而是"**首屏不会双请求、返回时恰好补一次**"这两条
 * 时序结论，而它完全取决于 Vue 真实生命周期：组件在 `KeepAlive` 命中时，**首次挂载会同时
 * 触发 `onMounted` 与 `onActivated`**（先 mounted 后 activated），离开时触发 `onDeactivated`。
 * 把这些 hook mock 掉，等于把要验证的前提假设成真。所以这里让 Vue 自己跑：
 * 拉取次数直接就是断言对象。
 *
 * ## 为什么要有中间那层包装组件
 *
 * `@vben/access` 的 `generateRoutesByFrontend`（`mapTree`）在 `meta.keepAlive` 为真时会把懒
 * 加载组件**重包一层**，包装组件 `name` 取**路由名**；`<KeepAlive>` 的 `include` 比的是
 * **组件名**。所以缓存能否命中的关键在那一层，用例必须照 `apps/web-antdv-next` 的真实形态搭：
 * 路由组件 = 名字为路由名的包装层 → 里面才是页面自己（页面 `defineOptions` 的名字不参与匹配）。
 * 这条链子目前没有任何现成用例覆盖，本文件顺带把它钉住。
 */

/** 页面自己的名字（真实情况：`index.vue` 里是 `EmployeeListPage`）。 */
const LIST_COMPONENT_NAME = 'EmployeeListPage';
/** 路由名（`tabbar.updateCacheTabs` 放进 `cachedTabs`、`KeepAlive.include` 认的就是它）。 */
const LIST_ROUTE_NAME = 'StaffingEmployeeList';
const DETAIL_ROUTE_NAME = 'StaffingEmployeeDetail';

const LIST_PATH = '/staffing/employee';
const DETAIL_PATH = '/staffing/employee/9001';

/** 复刻 `@vben/access` 里 keepAlive 路由的包装写法。 */
function wrapLikeAccessible(routeName: string, inner: Component): Component {
  return defineComponent({
    name: routeName,
    setup(_props, { attrs, slots }) {
      return () => h(inner, { ...attrs }, slots);
    },
  });
}

interface Harness {
  /** 每次拉取时页面里的分页/关键字状态，用来同时证明"拉了几次"和"状态被保留"。 */
  loads: string[];
  /** 组件根节点文本，用来证明组件实例被复用（没重新挂载）。 */
  text: () => string;
  include: ReturnType<typeof ref<string[]>>;
  push: (path: string) => Promise<void>;
  unmount: () => void;
}

/**
 * 搭一个等价于「BasicLayout 的 content.vue」的最小壳：
 * `<RouterView v-slot="{ Component, route }"><KeepAlive :include="cachedTabs">…`.
 */
async function mountHarness(options: {
  /** 是否渲染 `<KeepAlive>`：对应 `preferences.tabbar.keepAlive`。 */
  keepAlive: boolean;
  /** `include` 首帧是否已经含路由名：对应"页签是否已经登记进 `cachedTabs`"。 */
  includeFromStart: boolean;
}): Promise<Harness> {
  const loads: string[] = [];

  // 页面：`page`/`keyword` 是组件内状态 —— keepAlive 生效时它们跨往返保留
  const Page = defineComponent({
    name: LIST_COMPONENT_NAME,
    setup() {
      const page = ref(3);
      const keyword = ref('张');
      useActivatedRefresh(() => {
        loads.push(`page=${page.value}&keyword=${keyword.value}`);
      });
      return () => h('div', `${page.value}-${keyword.value}`);
    },
  });

  const Detail = defineComponent({
    name: 'EmployeeDetailPage',
    setup: () => () => h('div', 'detail'),
  });

  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        component: wrapLikeAccessible(LIST_ROUTE_NAME, Page),
        name: LIST_ROUTE_NAME,
        path: LIST_PATH,
      },
      { component: Detail, name: DETAIL_ROUTE_NAME, path: DETAIL_PATH },
    ],
  });

  // 对应 `tabbarStore.cachedTabs`：只有 `meta.keepAlive` 为真的页签名才会进来
  const include = ref<string[]>(
    options.includeFromStart ? [LIST_ROUTE_NAME] : [],
  );

  const Root = defineComponent({
    name: 'HarnessRoot',
    setup() {
      // 等价于 content.vue 的 `<RouterView v-slot>`：KeepAlive 必须在 RouterView **里面**，
      // 直接包住页面组件（包在 RouterView 外面缓存的就是 RouterView 自己了）。
      const renderPage = ({ Component: Page, route }: any) => {
        if (!Page) return null;
        const renderChild = () => h(Page, { key: route.fullPath });
        // 关掉全局 keepAlive 时不渲染 `<KeepAlive>`：对应 preferences.tabbar.keepAlive=false
        if (!options.keepAlive) return renderChild();
        return h(KeepAlive, { include: include.value }, renderChild);
      };
      return () => h(RouterView, null, { default: renderPage });
    },
  });

  const el = document.createElement('div');
  document.body.append(el);

  const app: App = createApp(Root);
  await router.push(LIST_PATH);
  await router.isReady();
  app.use(router);
  app.mount(el);
  await flush();

  return {
    include,
    loads,
    push: async (path: string) => {
      await router.push(path);
      await flush();
    },
    text: () => el.textContent ?? '',
    unmount: () => {
      app.unmount();
      el.remove();
    },
  };
}

/** 等两轮微任务 + 一轮宏任务：渲染后的 post effect（mounted/activated/deactivated）都在这里跑完。 */
async function flush(): Promise<void> {
  await nextTick();
  await nextTick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  await nextTick();
}

describe('useActivatedRefresh', () => {
  it('keepAlive 命中时，首次进入只拉一次（onMounted 与 onActivated 不会各拉一次）', async () => {
    const harness = await mountHarness({
      includeFromStart: true,
      keepAlive: true,
    });

    // 首屏：onMounted 与 onActivated 都触发了，闸门必须挡掉第二个
    expect(harness.loads).toEqual(['page=3&keyword=张']);

    harness.unmount();
  });

  it('从详情返回时恰好补一次，且页码/关键字原样保留', async () => {
    const harness = await mountHarness({
      includeFromStart: true,
      keepAlive: true,
    });
    expect(harness.loads).toHaveLength(1);

    // 去详情：列表被 deactivate ⇒ 不拉取（详情自己取自己的）
    await harness.push(DETAIL_PATH);
    expect(harness.loads).toHaveLength(1);

    // 返回列表：缓存命中，组件没重新挂载 ⇒ 补一次，且带的是离开前的 page=3 & keyword=张
    await harness.push(LIST_PATH);
    expect(harness.loads).toEqual(['page=3&keyword=张', 'page=3&keyword=张']);
    expect(harness.text()).toContain('3-张');

    // 再来一轮：每轮恰好一次（不是"第一次激活后每次都拉两次"）
    await harness.push(DETAIL_PATH);
    await harness.push(LIST_PATH);
    expect(harness.loads).toHaveLength(3);

    harness.unmount();
  });

  it('页签晚一帧才登记进 include 时，返回列表那一次刷新不会被吞掉', async () => {
    // 首帧 `cachedTabs` 还是空的（页签登记与首帧渲染谁先谁后不确定）⇒ 首次 onActivated
    // 会推迟到"第一次返回"才发；用"离开过没有"作闸门，这一次刷新仍然发得出去。
    const harness = await mountHarness({
      includeFromStart: false,
      keepAlive: true,
    });
    expect(harness.loads).toHaveLength(1);

    harness.include.value = [LIST_ROUTE_NAME]; // 页签登记完成
    await flush();

    await harness.push(DETAIL_PATH);
    await harness.push(LIST_PATH);
    expect(harness.loads).toHaveLength(2);

    harness.unmount();
  });

  it('关掉 keepAlive（preferences.tabbar.keepAlive=false）后每次进入都拉一次，也不会一次都不拉', async () => {
    // 没有 <KeepAlive> 时 onActivated / onDeactivated 一次都不触发，
    // 拉取必须仍然由 onMounted 兜住 —— 只挂 onActivated 的写法在这条路径上会白屏。
    const harness = await mountHarness({
      includeFromStart: false,
      keepAlive: false,
    });
    expect(harness.loads).toHaveLength(1);

    await harness.push(DETAIL_PATH);
    expect(harness.loads).toHaveLength(1);

    await harness.push(LIST_PATH);
    expect(harness.loads).toHaveLength(2); // 重新挂载 ⇒ 又拉一次

    harness.unmount();
  });
});
