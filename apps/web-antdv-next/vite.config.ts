import { defineConfig } from '@vben/vite-config';

import { loadEnv } from 'vite';

/**
 * 开发期代理
 *
 * 两条路径由 `VITE_NITRO_MOCK` 切换：
 *
 * - `true`（默认）：代理到本地 Nitro Mock（`apps/backend-mock`），按后端契约返回；
 * - `false`：代理到真实后端（`VITE_API_PROXY_TARGET`，默认 `http://127.0.0.1:8080`）。
 *   真实后端本身就在 `/api/**` 下，所以**不能**像 Mock 那样把 `/api` 前缀重写掉。
 *
 * 注：后端自 2026-09-20 起**已配置 CORS**（`kmpc.cors.*`，默认允许任意来源，错误响应也带跨域头），
 * 所以浏览器**可以直连** 8080（把 `VITE_GLOB_API_URL` 写成绝对地址即可），代理不再是硬性要求。
 * 保留代理是因为它更省事：同源、不触发预检，而且 Mock 与真实后端只靠一个开关切换。
 */
export default defineConfig(async ({ mode }) => {
  // 用本配置文件所在目录作为 env 目录，避免依赖 cwd
  const env = loadEnv(mode, import.meta.dirname);
  const useMock = env.VITE_NITRO_MOCK === 'true';
  const apiTarget = env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:8080';
  const aiTarget = env.VITE_AI_PROXY_TARGET || 'http://127.0.0.1:8090';

  return {
    application: {},
    vite: {
      build: {
        rolldownOptions: {
          output: {
            codeSplitting: {
              groups: [
                {
                  name(id) {
                    const match = id.match(
                      /\/langs\/(zh-CN|en-US|ko-KR|zh-TW)\//,
                    );
                    return match ? `locale-${match[1]}` : null;
                  },
                  priority: 40,
                },
                {
                  name: 'vendor-vue',
                  priority: 25,
                  test: /node_modules[\\/](vue|@vue|vue-router|pinia|vue-i18n|@intlify|@vueuse)[\\/]/,
                },
                {
                  name: 'vendor-antd-core',
                  priority: 22,
                  test: /node_modules[\\/](@antdv-next[\\/]cssinjs|@ant-design[\\/]|@v-c[\\/]util|@v-c[\\/]portal|@v-c[\\/]resize-observer|@v-c[\\/]mutate-observer|@v-c[\\/]trigger|@v-c[\\/]overflow|antdv-next[\\/]dist[\\/](_util|config-provider|theme|style|message|notification|button|app)[\\/])/,
                },
                {
                  name: 'vendor-zod',
                  priority: 20,
                  test: /node_modules[\\/]zod[\\/]/,
                },
                {
                  name: 'vben-core',
                  priority: 15,
                  test: /packages[\\/](@core[\\/]base|utils|constants|preferences|stores)[\\/]/,
                },
              ],
            },
          },
        },
      },
      server: {
        // 允许本地通过 /etc/hosts 映射 td<tenantId>.doixiao.com 访问开发服务器
        allowedHosts: ['.doixiao.com'],
        proxy: {
          // 必须排在 /api 之前，优先将 /api/ai/** 转发到独立的 kmp-ai 服务
          '/api/ai': {
            changeOrigin: true,
            target: aiTarget,
          },
          '/api': useMock
            ? {
                changeOrigin: true,
                // Mock 的端点挂在 nitro 的 /api 下，所以要去掉一层前缀
                rewrite: (path) => path.replace(/^\/api/, ''),
                target: 'http://localhost:5320/api',
                ws: true,
              }
            : {
                changeOrigin: true,
                // 真实后端自身带 /api 前缀，**不做重写**
                target: apiTarget,
                ws: true,
              },
        },
      },
    },
  };
});
