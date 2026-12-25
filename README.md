# KMP Admin — 多校区幼儿园与教育集团管理后台前端

基于 **Vue 3 + TypeScript + Ant Design Vue（antdv-next）+ Vben Admin 5** 构建的现代化教务与运营管理后台，配套 [kmp3](https://github.com/penweizgx/kmp3) 多租户后端服务使用。

> **在线体验与文档**
>
> - **在线演示环境**：[https://demo.doixiao.com/](https://demo.doixiao.com/)（内置「星辰教育集团」演示数据，登录页可直接一键切换 6 种角色体验，无需注册）
> - **产品官网**：[https://www.doixiao.com/](https://www.doixiao.com/)
> - **在线用户手册**：[https://demo.doixiao.com/help/](https://demo.doixiao.com/help/)

---

## 项目缘起

这个项目最早始于 **2014 年夏天**，是我个人的一段创业经历。那段创业早已结束，当初唯一的一个真实用户也已经不在了。

原始系统前后迭代过两个大版本，都是用 Java 写的。现在你看到的这一版，是借助 AI 的能力把全部代码从头重写了一遍：后端换成了 **Kotlin**——其实我自己并不熟悉 Kotlin 语法，之前也没用它写过项目，当前前后端仓库里的全部代码基本都是通过 AI 生成的。过程中陆续用过 **DeepSeek、Codex、Gemini**，选的都是各自最低费用的版本，一个额度用完了就换下一个，也算是把各家工具都尝了个鲜。

之所以再折腾一遍这个已经“死掉”的项目，是因为我对这套业务逻辑非常熟悉，正好借着 AI 时代，拿一个自己真正懂的真实业务场景来好好练练手。

---

## 核心功能一览

- **多租户与多校区切换**：支持多工作区（机构）登录选择，顶部全局校区选择器实时限定业务视图与数据范围。
- **工作台与全局命令面板**：核心运营指标总览、快捷入口与键盘命令面板（Command Palette）。
- **组织架构与校历**：集团/总部/校区管理、校区参数配置、国家与校区双层校历维护。
- **教职工与权限管理**：员工档案与任教分配、平台角色模板、租户定制角色与按钮级权限控制。
- **招生、学籍与班级**：招生预约跟进、学生档案与快捷抽屉、监护人管理、学段/学期/班级花名册与就读轨迹。
- **日常考勤与请假**：班级每日点名、批量考勤状态维护、请假审批与考勤联动。
- **收费与财务管理**：收费项目与费率、单笔/批量/月度计费、预收与诚意金账户、单据查询与财务流水。
- **数据字典与国际化**：平台级/租户级数据字典配置，支持 **简体中文 / English** 界面切换。

---

## 技术栈与目录结构

- **核心技术栈**：Vue 3 · TypeScript · Vite · Ant Design Vue（`antdv-next`）· TailwindCSS · Pinia · pnpm monorepo + Turborepo

```text
kmp-admin-vue/
├── apps/
│   ├── web-antdv-next/      # 管理后台主应用
│   └── backend-mock/        # 本地开发 Mock 服务（离线体验界面用）
├── packages/                # 共享框架与基础能力包（@core / effects / @vben/*）
├── internal/                # 构建、ESLint、TypeScript、Vite 等工程配置
├── Dockerfile               # 多阶段构建（Node 22 + Nginx 1.27）
└── nginx.conf               # 容器内静态托管与 /api/ 反向代理配置
```

---

## 快速开始

### 方式一：使用 Docker 镜像运行（推荐）

镜像已通过 GitHub Actions 自动构建并发布至 GHCR（`linux/amd64`），容器内已内置 Nginx 并将 `/api/` 反向代理至 `http://backend:8080`：

```bash
docker pull ghcr.io/penweizgx/kmp-admin-vue:latest
```

将前端容器与 [kmp3](https://github.com/penweizgx/kmp3) 后端容器置于同一 Docker 网络（后端服务名为 `backend`），映射 `80` 端口即可访问；内置 `/healthz` 健康检查端点。

### 方式二：源码本地运行

#### 环境要求

- **Node.js**：`^22.18.0 || ^24.12.0`
- **pnpm**：`>=11.0.0`（项目通过 Corepack 锁定 `pnpm@11.16.0`）

#### 安装与启动

```bash
# 1. 克隆仓库并安装依赖
git clone https://github.com/penweizgx/kmp-admin-vue.git
cd kmp-admin-vue
pnpm install

# 2. 对接本地真实后端 kmp3（默认代理到 http://127.0.0.1:8080）
VITE_NITRO_MOCK=false pnpm dev

# 或者：不启动后端，使用内置 Nitro Mock 离线预览界面
pnpm dev
```

启动后在浏览器访问终端输出的本地地址（默认 `http://localhost:5999`）。

> 若后端不在默认地址，可在启动时通过 `VITE_API_PROXY_TARGET=http://<host>:<port> VITE_NITRO_MOCK=false pnpm dev` 指定代理目标；生产构建默认请求同源 `/api` 前缀（见 `apps/web-antdv-next/.env.production`）。

#### 常用命令

| 命令 | 说明 |
| --- | --- |
| `pnpm dev` | 启动本地开发服务器 |
| `pnpm build:web` | 生产环境打包（产物输出至 `apps/web-antdv-next/dist`） |
| `pnpm preview` | 本地预览生产构建产物 |
| `pnpm check:type` | TypeScript 类型检查 |
| `pnpm test:unit` | 运行 Vitest 单元测试 |
| `pnpm lint` | 代码风格与静态检查 |

---

## 相关项目

| 仓库 | 说明 | 线上地址 |
| --- | --- | --- |
| [kmp3](https://github.com/penweizgx/kmp3) | 后端服务项目 | - |
| [kmp-help](https://github.com/penweizgx/kmp-help) | 帮助文档 | [https://demo.doixiao.com/help/](https://demo.doixiao.com/help/) |
| [kmp-website](https://github.com/penweizgx/kmp-website) | 产品网站 | [https://www.doixiao.com/](https://www.doixiao.com/) |

---

## 许可与致谢

基于 MIT 协议开源，感谢 [vbenjs/vue-vben-admin](https://github.com/vbenjs/vue-vben-admin) 提供的优秀前端架构基础。
