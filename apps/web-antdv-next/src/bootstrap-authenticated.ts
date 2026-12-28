import type { App } from 'vue';

let appInstance: App | null = null;
let readyPromise: null | Promise<void> = null;

function setAppInstance(app: App) {
  appInstance = app;
}

/**
 * 延迟初始化仅登录后业务页面所需的底座能力（Antdv 表单组件适配器、tippy、Motion）。
 * 登录页只需轻量表单与校验，避免未登录访问时把后台底座全部打入首屏。
 */
function ensureAuthenticatedAppReady(): Promise<void> {
  if (readyPromise) {
    return readyPromise;
  }

  readyPromise = (async () => {
    const [{ initComponentAdapter }, { initTippy }, { MotionPlugin }] =
      await Promise.all([
        import('./adapter/component'),
        import('@vben/common-ui/es/tippy'),
        import('@vben/plugins/motion'),
      ]);

    await initComponentAdapter();

    if (appInstance) {
      initTippy(appInstance);
      appInstance.use(MotionPlugin);
    }
  })().catch((error) => {
    readyPromise = null;
    throw error;
  });

  return readyPromise;
}

export { ensureAuthenticatedAppReady, setAppInstance };
