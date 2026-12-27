import { spawn } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('..', import.meta.url).pathname;

// node_modules/.bin 底下是 shell shim，只能由 shell 執行；
// 這裡直接跑套件的 JS 入口，PID 與輸出都更好掌握
function entry(packageName, relative) {
  const path = join(root, 'node_modules', packageName, relative);
  if (!existsSync(path)) {
    throw new Error(`找不到入口檔：${path}`);
  }
  return path;
}

const tasks = [
  { args: [entry('vite', 'bin/vite.js'), 'build', '--watch'] },
  { args: [entry('wrangler', 'bin/wrangler.js'), 'dev'] },
];

const children = [];

for (const task of tasks) {
  const child = spawn(process.execPath, task.args, {
    cwd: root,
    stdio: 'inherit',
  });
  child.on('error', (error) => {
    console.error(error.message);
  });
  // 一定要掛 exit 監聽器，否則 Node 會 unref 子行程 handle，
  // 父行程事件迴圈一空就結束，子行程變成孤兒殘留
  child.on('exit', () => {
    if (!shuttingDown) shutdown('SIGTERM');
  });
  children.push(child);
}

/** 行程群組 ID；Node 沒有內建 API，從 /proc 讀 */
function processGroupId() {
  try {
    const stat = readFileSync('/proc/self/stat', 'utf8');
    // 欄位順序：pid (comm) state ppid pgrp
    return Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[2]);
  } catch {
    return process.pid;
  }
}

const groupId = processGroupId();

function killAll(signal) {
  for (const child of children) {
    if (child.pid === undefined) continue;
    try {
      process.kill(child.pid, signal);
    } catch {
      // 行程可能已結束
    }
  }
  try {
    // 整個群組一起清掉，連 vite/wrangler 底下的 esbuild、workerd 都算在內
    process.kill(-groupId, signal);
  } catch {
    // 群組可能已結束
  }
}

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;

  killAll(signal);
  // 不理會中斷的行程用 SIGKILL 收尾，避免下一輪 dev 疊加殘留
  setTimeout(() => {
    killAll('SIGKILL');
    process.exit(0);
  }, 1500);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGHUP', () => shutdown('SIGHUP'));
process.on('exit', () => killAll('SIGKILL'));

/**
 * pnpm 會用 shell 包一層並把腳本放進新的行程群組，終端 Ctrl+C 的訊號
 * 不一定送得到本行程。因此監看祖先行程鏈：一旦原本的祖先消失
 * （代表 pnpm 已被中斷），就自行收尾，避免留下孤兒行程。
 */
function ancestorChain() {
  const chain = [];
  let pid = process.ppid;
  // Linux 才有 /proc，其他平台退化成只監看直接父行程
  while (pid > 1) {
    chain.push(pid);
    let ppid = 0;
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      ppid = Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1]);
    } catch {
      break;
    }
    pid = ppid;
  }
  return chain;
}

const initialParent = process.ppid;
const watched = new Set(ancestorChain());

setInterval(() => {
  if (process.ppid !== initialParent) {
    shutdown('SIGTERM');
    return;
  }
  const current = new Set(ancestorChain());
  for (const pid of watched) {
    if (!current.has(pid)) {
      shutdown('SIGTERM');
      return;
    }
  }
}, 300);
