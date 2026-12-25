#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# 本地联调/测试用的前端 dev server 管理脚本（Vite + 真实后端代理）
#
# 项目默认 `pnpm dev` 走 Nitro Mock（VITE_NITRO_MOCK=true）；连真实后端要靠
# 未跟踪的 .env.development.local（VITE_NITRO_MOCK=false），新检出/新机器无法复现。
# 本脚本显式注入环境变量，不需要改任何 .env 文件：
#   VITE_NITRO_MOCK=false + VITE_API_PROXY_TARGET=<后端地址>
#   ⇒ /api 同源代理到后端，无 CORS。
#
# 启动方式：默认先走 `pnpm -F @vben/web-antdv-next run dev`；若 pnpm 因
# corepack 版本切换 / Node 与已安装原生依赖架构不一致（典型报错
# ERR_PNPM_PNPM_ENGINE_NO_NATIVE_BINARY、Cannot find native binding）而失败，
# 自动回退为“用本机 node 直接跑仓内 vite”，并在日志里写明回退原因。
# 若 pnpm 失败原因是原生依赖架构不一致（本机已知问题），会记下标记，后续启动直接
# 走 node + vite（省几秒）；环境修好后用 --pnpm 强制重试即可清除标记。
#
# 用法：
#   scripts/dev-server.sh start   [选项]   启动 dev server 并等到首页可访问
#   scripts/dev-server.sh stop             停止本脚本启动的 dev server
#   scripts/dev-server.sh restart [选项]   停止后重新启动
#   scripts/dev-server.sh status           查看 PID / 端口 / HTTP 状态 / 启动方式 / 日志
#   scripts/dev-server.sh logs             跟踪日志（Ctrl-C 退出）
#   scripts/dev-server.sh wait             只等待可访问（服务已在跑时用）
#
# start 选项：
#   --port <端口>                 默认 5999（VITE_PORT）
#   --api-target <URL>            /api 代理目标，默认 http://127.0.0.1:8080
#   --mock                        改用 Nitro Mock（VITE_NITRO_MOCK=true），不连后端
#   --pnpm                        只走 pnpm，失败不回退
#   --direct                      跳过 pnpm，直接用 node 跑仓内 vite
#   --timeout <秒>                启动等待超时，默认 120
#
# 环境变量：DEV_SERVER_STATE_DIR 可改状态目录（默认 node_modules/.cache/dev-server）。
# 前置条件：本仓根目录已执行过 pnpm install（脚本会检查 node_modules）。
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

# 注意：变量后面紧跟中文/全角标点时一律写成 ${var}。macOS 自带 bash 3.2 在
# zh_CN.UTF-8 等 UTF-8 locale 下会把全角字符的首字节并入变量名（配合 set -u
# 报 "pid?: unbound variable"）。
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
APP_DIR="$ROOT/apps/web-antdv-next"
VITE_BIN="$ROOT/node_modules/vite/bin/vite.js"
PORT=5999
API_TARGET="${VITE_API_PROXY_TARGET:-http://127.0.0.1:8080}"
MOCK=0
LAUNCHER=auto # auto | pnpm | direct
TIMEOUT=120

: "${DEV_SERVER_STATE_DIR:=$ROOT/node_modules/.cache/dev-server}"
STATE_DIR="$DEV_SERVER_STATE_DIR"

info() { printf '→ %s\n' "$*"; }
ok()   { printf '✅ %s\n' "$*"; }
warn() { printf '⚠️  %s\n' "$*" >&2; }
die()  { printf '❌ %s\n' "$*" >&2; exit 1; }

usage() {
    awk 'NR>1 && /^#!/{exit} NR>1 && /^#/ {sub(/^# ?/,""); print; next} NR>1 {exit}' "${BASH_SOURCE[0]}"
}

state_paths() {
    PID_FILE="$STATE_DIR/frontend-$PORT.pid"
    LOG_FILE="$STATE_DIR/frontend-$PORT.log"
    LAUNCHER_FILE="$STATE_DIR/frontend-$PORT.launcher"
    PNPM_LOG_FILE="$STATE_DIR/frontend-$PORT.pnpm-attempt.log"
    PNPM_BROKEN_MARKER="$STATE_DIR/frontend-pnpm-unsupported"
}

read_pid() { [[ -f "$PID_FILE" ]] && cat "$PID_FILE" 2>/dev/null || true; }
pid_alive() { local p="${1:-}"; [[ -n "$p" ]] && kill -0 "$p" 2>/dev/null; }

port_pids() { lsof -nP -tiTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true; }

kill_tree() {
    local pid="$1" child
    for child in $(pgrep -P "$pid" 2>/dev/null || true); do
        kill_tree "$child"
    done
    kill "$pid" 2>/dev/null || true
}

# 端口上的监听进程若是 node（vite/pnpm 的子进程），视为本脚本残留；否则交人工处理。
free_port_if_ours() {
    local pids p txt
    pids="$(port_pids)"
    [[ -z "$pids" ]] && return 0
    for p in $pids; do
        txt="$(lsof -nP -p "$p" -d txt 2>/dev/null || true)"
        if printf '%s\n' "$txt" | grep -qiE '/node$'; then
            info "端口 $PORT 仍被 node 进程 $p 占用，发送 TERM"
            kill "$p" 2>/dev/null || true
            for _ in $(seq 1 40); do pid_alive "$p" || break; sleep 0.5; done
            kill -9 "$p" 2>/dev/null || true
        else
            warn "端口 $PORT 被非 node 进程占用（PID ${p}），请手动确认：lsof -nP -iTCP:$PORT -sTCP:LISTEN"
            return 1
        fi
    done
}

# 选一个能用的 pnpm（兼容受限 PATH 与坏掉的全局 pnpm）
resolve_pnpm() {
    if command -v pnpm >/dev/null 2>&1 && pnpm -v >/dev/null 2>&1; then
        PNPM_BIN="$(command -v pnpm)"
        return 0
    fi
    local candidate
    for candidate in /opt/homebrew/bin/pnpm /usr/local/bin/pnpm; do
        if [[ -x "$candidate" ]] && "$candidate" -v >/dev/null 2>&1; then
            PNPM_BIN="$candidate"
            return 0
        fi
    done
    return 1
}

# 直接跑 vite 时用的 node（优先 PATH，其次常见安装位置）
resolve_node() {
    if command -v node >/dev/null 2>&1; then
        NODE_BIN="$(command -v node)"
        return 0
    fi
    local candidate
    for candidate in /usr/local/bin/node /opt/homebrew/bin/node; do
        if [[ -x "$candidate" ]]; then
            NODE_BIN="$candidate"
            return 0
        fi
    done
    return 1
}

ensure_prereqs() {
    [[ -d "$ROOT/node_modules" ]] || die "依赖未安装：先在 $ROOT 执行 pnpm install"
    [[ -f "$VITE_BIN" ]] || die "找不到仓内 vite：${VITE_BIN}（依赖不完整，先 pnpm install）"
}

stop_instance() {
    local quiet="${1:-0}" pid
    pid="$(read_pid)"
    if pid_alive "$pid"; then
        info "停止 dev server PID ${pid}（含子进程）"
        kill_tree "$pid"
        # 以“端口是否真正释放”为准：进程可能已成僵尸（kill -0 仍为真）但不占端口
        for _ in $(seq 1 60); do
            [[ -z "$(port_pids)" ]] && break
            sleep 0.5
        done
        if [[ -n "$(port_pids)" ]]; then
            warn "端口 $PORT 仍被占用，强制结束 PID $pid"
            kill -9 "$pid" 2>/dev/null || true
            for p in $(port_pids); do kill -9 "$p" 2>/dev/null || true; done
            sleep 1
        fi
    elif [[ -n "$pid" ]]; then
        [[ "$quiet" -eq 1 ]] || warn "PID 文件残留（$pid 已不在），清理状态文件"
    fi
    rm -f "$PID_FILE" "$LAUNCHER_FILE"
    free_port_if_ours || return 1
}

probe_http() {
    curl -fsS --max-time 3 -o /dev/null "http://127.0.0.1:$PORT/" 2>/dev/null
}

wait_http() {
    local quiet="${1:-0}" deadline=$((SECONDS + TIMEOUT)) pid
    info "等待 dev server http://127.0.0.1:$PORT/（最多 ${TIMEOUT}s）"
    while [[ $SECONDS -lt $deadline ]]; do
        pid="$(read_pid)"
        if [[ -n "$pid" ]] && ! pid_alive "$pid"; then
            if [[ "$quiet" -eq 1 ]]; then
                printf '   本次启动进程已退出（PID %s），详见日志\n' "$pid" >&2
            else
                printf '❌ 进程已退出（PID %s）。日志尾部：\n' "$pid" >&2
                tail -n 40 "$LOG_FILE" >&2 2>/dev/null || true
            fi
            return 1
        fi
        probe_http && { ok "页面已可访问：http://127.0.0.1:$PORT/"; return 0; }
        sleep 1
    done
    if [[ "$quiet" -eq 1 ]]; then
        printf '   等待超时（%ss）\n' "$TIMEOUT" >&2
    else
        printf '❌ 等待超时（%ss）。日志尾部：\n' "$TIMEOUT" >&2
        tail -n 40 "$LOG_FILE" >&2 2>/dev/null || true
    fi
    return 1
}

launch_pnpm() {
    resolve_pnpm || return 1
    info "启动方式：pnpm（$PNPM_BIN -F @vben/web-antdv-next run dev）"
    nohup "$PNPM_BIN" -C "$ROOT" -F '@vben/web-antdv-next' run dev >"$LOG_FILE" 2>&1 &
    echo $! >"$PID_FILE"
    echo "pnpm" >"$LAUNCHER_FILE"
    return 0
}

launch_direct() {
    resolve_node || die "找不到 node（PATH、/usr/local/bin、/opt/homebrew/bin 都没有）"
    info "启动方式：node 直接跑仓内 vite（$NODE_BIN ${VITE_BIN}）"
    # npm_lifecycle_script 供 @vben/vite-config 的 env 加载器判断 --mode；缺了它端口/开关会退回默认值
    export NODE_BIN APP_DIR VITE_BIN PORT
    nohup env \
        npm_lifecycle_script='pnpm vite --mode development' \
        VITE_PORT="$PORT" \
        VITE_NITRO_MOCK="$VITE_NITRO_MOCK_VALUE" \
        VITE_API_PROXY_TARGET="$API_TARGET" \
        sh -c 'cd "$APP_DIR" && exec "$NODE_BIN" "$VITE_BIN" --mode development --port "$PORT" --strictPort' \
        >"$LOG_FILE" 2>&1 &
    echo $! >"$PID_FILE"
    echo "direct" >"$LAUNCHER_FILE"
}

start_instance() {
    state_paths
    mkdir -p "$STATE_DIR"
    [[ "$LAUNCHER" == "pnpm" ]] && rm -f "$PNPM_BROKEN_MARKER"
    [[ "$PORT" =~ ^[0-9]+$ ]] || die "端口必须是数字：$PORT"

    stop_instance || die "端口 $PORT 被其他进程占用，未启动新实例"
    ensure_prereqs

    if [[ "$MOCK" -eq 1 ]]; then
        VITE_NITRO_MOCK_VALUE=true
        info "接口模式：Nitro Mock（VITE_NITRO_MOCK=true）"
    else
        VITE_NITRO_MOCK_VALUE=false
        info "接口模式：真实后端（VITE_NITRO_MOCK=false，/api 代理到 ${API_TARGET}）"
    fi

    local started=1 pnpm_attempted=0
    if [[ "$LAUNCHER" == "auto" ]] && [[ -f "$PNPM_BROKEN_MARKER" ]]; then
        LAUNCHER=direct
        info "上次 pnpm 因原生依赖架构不一致失败，本次直接使用 node + vite（--pnpm 可强制重试）"
    fi
    if [[ "$LAUNCHER" != "direct" ]]; then
        pnpm_attempted=1
        if launch_pnpm; then
            started=0
            if wait_http 1; then
                rm -f "$PNPM_BROKEN_MARKER"
            else
                started=1
            fi
        elif [[ "$LAUNCHER" == "pnpm" ]]; then
            die "找不到可用的 pnpm（--pnpm 要求 pnpm 可用）"
        else
            warn "没有可用的 pnpm，改用 node 直接跑 vite"
        fi
    fi

    if [[ "$started" -ne 0 ]]; then
        # pnpm 失败的原因留档，主日志换成本次 direct 启动的输出
        if [[ "$pnpm_attempted" -eq 1 ]] && [[ -f "$LOG_FILE" ]]; then
            cp "$LOG_FILE" "$PNPM_LOG_FILE" 2>/dev/null || true
            if grep -qE 'ERR_PNPM_PNPM_ENGINE_NO_NATIVE_BINARY|Cannot find (module|native binding).*rolldown|rolldown-binding' "$PNPM_LOG_FILE" 2>/dev/null; then
                : >"$PNPM_BROKEN_MARKER"
            fi
            warn "pnpm 启动失败（日志：${PNPM_LOG_FILE}），回退为 node + vite"
        fi
        stop_instance 1 || true
        launch_direct
        wait_http || {
            stop_instance || true
            die "启动失败，已清理 dev server（两种启动方式均失败）"
        }
    fi

    ok "前端已启动：http://127.0.0.1:$PORT/（启动方式 $(cat "$LAUNCHER_FILE" 2>/dev/null || echo '?')）"
    if [[ "$MOCK" -eq 0 ]]; then
        printf '   提示：后端需已在 %s 提供 /api（可用 kmp3/scripts/dev-server.sh start）\n' "$API_TARGET"
    fi
}

cmd_status() {
    state_paths
    local pid code
    pid="$(read_pid)"
    if pid_alive "$pid"; then
        ok "运行中：PID ${pid}，端口 ${PORT}，启动方式 $(cat "$LAUNCHER_FILE" 2>/dev/null || echo '未知')"
    elif [[ -n "$pid" ]]; then
        warn "PID 文件存在但进程不在（PID ${pid}）"
    else
        printf 'ℹ️  未发现本脚本启动的 dev server（端口 %s）\n' "$PORT"
    fi
    code="$(curl -sS --max-time 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/" 2>/dev/null || true)"
    printf '   HTTP：%s\n' "${code:-不可达}"
    printf '   日志：%s\n   状态目录：%s\n' "$LOG_FILE" "$STATE_DIR"
}

cmd_logs() {
    state_paths
    [[ -f "$LOG_FILE" ]] || die "日志不存在：$LOG_FILE"
    exec tail -n 100 -f "$LOG_FILE"
}

cmd_wait() {
    state_paths
    wait_http
}

# ── 参数解析 ────────────────────────────────────────────────────────────────
CMD="${1:-help}"
shift || true
while [[ $# -gt 0 ]]; do
    case "$1" in
        --port)         PORT="${2:?--port 需要值}"; shift 2 ;;
        --port=*)       PORT="${1#*=}"; shift ;;
        --api-target)   API_TARGET="${2:?--api-target 需要值}"; shift 2 ;;
        --api-target=*) API_TARGET="${1#*=}"; shift ;;
        --mock)         MOCK=1; shift ;;
        --pnpm)         LAUNCHER=pnpm; shift ;;
        --direct)       LAUNCHER=direct; shift ;;
        --timeout)      TIMEOUT="${2:?--timeout 需要值}"; shift 2 ;;
        --timeout=*)    TIMEOUT="${1#*=}"; shift ;;
        -h|--help)      usage; exit 0 ;;
        *)              die "未知参数：${1}（--help 查看用法）" ;;
    esac
done

state_paths
case "$CMD" in
    start)   start_instance ;;
    stop)    stop_instance && ok "已停止（端口 $PORT 已释放）" ;;
    restart) start_instance ;;
    status)  cmd_status ;;
    logs)    cmd_logs ;;
    wait)    cmd_wait ;;
    help|-h|--help) usage ;;
    *)       die "未知命令：${CMD}（--help 查看用法）" ;;
esac
