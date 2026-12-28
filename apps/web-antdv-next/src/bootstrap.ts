import { createApp, watchEffect } from 'vue';

import { registerAccessDirective } from '@vben/access';
import { registerLoadingDirective } from '@vben/common-ui/es/loading';
import { preferences } from '@vben/preferences';
import { initStores } from '@vben/stores';
import '@vben/styles';
import '@vben/styles/antdv-next';

import { useTitle } from '@vueuse/core';

import { $t, setupI18n } from '#/locales';

import { initSetupVbenForm } from './adapter/form';
import App from './app.vue';
import { setAppInstance } from './bootstrap-authenticated';
import { router } from './router';

import './ui2/tokens.css';

async function bootstrap(namespace: string) {
  const app = createApp(App);
  setAppInstance(app);

  // 注册v-loading指令
  registerLoadingDirective(app, {
    loading: 'loading', // 在这里可以自定义指令名称，也可以明确提供false表示不注册这个指令
    spinning: 'spinning',
  });

  // 并发完成首屏必需的表单基础配置、国际化与状态库初始化；
  // 登录后才使用的 Antdv 组件适配器、tippy、Motion 与业务路由表延迟到认证守卫中按需加载
  await Promise.all([
    initSetupVbenForm(),
    setupI18n(app),
    initStores(app, { namespace }),
  ]);

  // 安装权限指令
  registerAccessDirective(app);

  // 配置路由及路由守卫
  app.use(router);

  // 动态更新标题
  watchEffect(() => {
    if (preferences.app.dynamicTitle) {
      const routeTitle = router.currentRoute.value.meta?.title;
      const pageTitle =
        (routeTitle ? `${$t(routeTitle)} - ` : '') + preferences.app.name;
      useTitle(pageTitle);
    }
  });

  app.mount('#app');
}

export { bootstrap };
