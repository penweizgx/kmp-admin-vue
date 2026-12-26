# KMP Admin — Multi-Campus Kindergarten & Education Group Admin Frontend

[简体中文](./README.md) | **English**

A modern academic and operations management dashboard built with **Vue 3 + TypeScript + Ant Design Vue (`antdv-next`) + Vben Admin 5**, designed to pair with the [kmp3](https://github.com/penweizgx/kmp3) multi-tenant backend.

> **Live Demo & Documentation**
>
> - **Online Demo**: [https://demo.doixiao.com/](https://demo.doixiao.com/) (Preloaded with "Starlight Education Group" demo data; one-click switching across 6 roles on the login page, no registration required)
> - **Product Website**: [https://www.doixiao.com/](https://www.doixiao.com/)
> - **Online User Guide**: [https://demo.doixiao.com/help/](https://demo.doixiao.com/help/)

---

## Key Features

- **Multi-Tenant & Multi-Campus Switching**: Supports multi-workspace (organization) login selection, with a global campus switcher in the top bar that scopes views and data in real time.
- **Dashboard & Command Palette**: Overview of key operational metrics, quick actions, and a keyboard-driven Command Palette.
- **Organization & School Calendar**: Group/HQ/campus hierarchy management, campus settings, and two-tier national + campus calendar maintenance.
- **Staffing & Access Control**: Employee profiles and teaching assignments, platform role templates, tenant custom roles, and button-level permissions.
- **Admissions, Enrollment & Classes**: Admission lead tracking, student profiles with quick drawers, guardian contacts, school stages/terms/class rosters, and enrollment timelines.
- **Daily Attendance & Leave**: Daily class roll call, batch attendance updates, leave approvals, and automatic attendance synchronization.
- **Billing & Finance**: Fee subjects and rate standards, single/batch/monthly billing, prepaid & deposit accounts, billing documents, and financial ledger movements.
- **Data Dictionary & i18n**: Platform- and tenant-level dictionary configuration with **Simplified Chinese / English** UI switching.

---

## Tech Stack & Directory Structure

- **Core Stack**: Vue 3 · TypeScript · Vite · Ant Design Vue (`antdv-next`) · TailwindCSS · Pinia · pnpm monorepo + Turborepo

```text
kmp-admin-vue/
├── apps/
│   ├── web-antdv-next/      # Main admin web application
│   └── backend-mock/        # Local mock server (for offline UI preview)
├── packages/                # Shared framework & foundation packages (@core / effects / @vben/*)
├── internal/                # Build, ESLint, TypeScript, and Vite tooling configs
├── Dockerfile               # Multi-stage build (Node 22 + Nginx 1.27)
└── nginx.conf               # Static hosting & /api/ reverse proxy configuration
```

---

## Quick Start

### Option 1: Run with Docker Image (Recommended)

Images are automatically built and published to GHCR (`linux/amd64`) via GitHub Actions. The container bundles Nginx and reverse-proxies `/api/` to `http://backend:8080`:

```bash
docker pull ghcr.io/penweizgx/kmp-admin-vue:latest
```

Place this container on the same Docker network as the [kmp3](https://github.com/penweizgx/kmp3) backend container (service name `backend`) and expose port `80`. Includes a built-in `/healthz` health check endpoint.

### Option 2: Run Locally from Source

#### Requirements

- **Node.js**: `^22.18.0 || ^24.12.0`
- **pnpm**: `>=11.0.0` (locked to `pnpm@11.16.0` via Corepack)

#### Install & Start

```bash
# 1. Clone and install dependencies
git clone https://github.com/penweizgx/kmp-admin-vue.git
cd kmp-admin-vue
pnpm install

# 2. Connect to a local kmp3 backend (proxies to http://127.0.0.1:8080 by default)
VITE_NITRO_MOCK=false pnpm dev

# Or preview the UI offline with the built-in Nitro Mock server
pnpm dev
```

Open the local URL printed in the terminal (default: `http://localhost:5999`).

> If your backend runs on a different host/port, pass `VITE_API_PROXY_TARGET=http://<host>:<port> VITE_NITRO_MOCK=false pnpm dev`. Production builds target same-origin `/api` by default (see `apps/web-antdv-next/.env.production`).

#### Common Commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Start local development server |
| `pnpm build:web` | Build production bundle (output: `apps/web-antdv-next/dist`) |
| `pnpm preview` | Preview production build locally |
| `pnpm check:type` | Run TypeScript type checking |
| `pnpm test:unit` | Run Vitest unit tests |
| `pnpm lint` | Run linting & code style checks |

---

## Related Projects

| Repository | Description | Live URL |
| --- | --- | --- |
| [kmp3](https://github.com/penweizgx/kmp3) | Backend service | - |
| [kmp-help](https://github.com/penweizgx/kmp-help) | Online user documentation | [https://demo.doixiao.com/help/](https://demo.doixiao.com/help/) |
| [kmp-website](https://github.com/penweizgx/kmp-website) | Official product website | [https://www.doixiao.com/](https://www.doixiao.com/) |

---

## License & Acknowledgments

Open-sourced under the MIT License. Thanks to [vbenjs/vue-vben-admin](https://github.com/vbenjs/vue-vben-admin) for the frontend architecture foundation.
