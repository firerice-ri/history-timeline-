// 历史事件时间线 · Electron 主进程
// 职责：启动内置 Node 服务（原生 OCR 依赖），打开独立窗口加载本地服务
const { app, BrowserWindow, shell, dialog } = require('electron');
const { spawn } = require('child_process');
const path = require('path');
const http = require('http');
const net = require('net');
const fs = require('fs');

const HOST = '127.0.0.1';

let serverProc = null;
let serverExited = false;
let win = null;

// 读取 .env（简单 KEY=VALUE 解析，跳过注释与空行），避免依赖 node --env-file 的版本与优先级差异
function loadEnvFile(filePath) {
  const env = { ...process.env };
  try {
    const content = fs.readFileSync(filePath, 'utf8');
    for (const rawLine of content.split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      const key = line.slice(0, eq).trim();
      const value = line.slice(eq + 1).trim();
      if (key) env[key] = value;
    }
  } catch (e) { /* .env 不存在则忽略 */ }
  return env;
}

// 挑一个空闲端口，避免固定端口被上次残留进程占用导致启动失败
function getFreePort() {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.once('error', () => resolve(3001));
    srv.listen(0, HOST, () => {
      const port = srv.address().port;
      srv.close(() => resolve(port));
    });
  });
}

async function startServer() {
  const port = await getFreePort();
  const env = loadEnvFile(path.join(__dirname, '.env'));
  env.PORT = String(port);
  // 服务日志写到 server.log（每次启动覆盖）；用 openSync 拿有效 fd，避免 createWriteStream 的 fd 为 null 导致 spawn 报错
  const logFd = fs.openSync(path.join(__dirname, 'server.log'), 'w');
  serverExited = false;
  serverProc = spawn(path.join(__dirname, 'node.exe'), ['server.js'], {
    cwd: __dirname,
    windowsHide: true,
    env,
    stdio: ['ignore', logFd, logFd],
  });
  serverProc.on('exit', () => {
    serverExited = true;
    serverProc = null;
    try { fs.closeSync(logFd); } catch (e) { /* ignore */ }
  });
  return port;
}

function stopServer() {
  if (serverProc) {
    try { serverProc.kill(); } catch (e) { /* ignore */ }
    serverProc = null;
  }
}

function showStartError(msg) {
  try {
    dialog.showMessageBoxSync({
      type: 'error',
      title: '启动失败',
      message: '内置服务启动失败',
      detail: msg + '\n\n请查看 resources/app/server.log 了解详情。',
    });
  } catch (e) { /* ignore */ }
  app.quit();
}

function waitForServer(url, cb, tries = 0) {
  if (serverExited) { showStartError('服务进程意外退出。'); return; }
  if (tries > 60) { showStartError('服务启动超时。'); return; }
  const req = http.get(url + '/', (res) => {
    res.resume();
    cb();
  });
  req.on('error', () => {
    setTimeout(() => waitForServer(url, cb, tries + 1), 250);
  });
  req.setTimeout(2000, () => req.destroy());
}

function createWindow(url) {
  win = new BrowserWindow({
    width: 1300,
    height: 860,
    minWidth: 960,
    minHeight: 640,
    title: '历史事件时间线',
    icon: path.join(__dirname, 'icon.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#f5efe1',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.loadURL(url);
  win.on('closed', () => { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });

  app.whenReady().then(async () => {
    const port = await startServer();
    const url = `http://${HOST}:${port}`;
    waitForServer(url, () => createWindow(url));
  });

  app.on('window-all-closed', () => {
    stopServer();
    app.quit();
  });

  app.on('before-quit', stopServer);

  // 主进程异常时也清理子进程，避免残留 node.exe 占用端口
  process.on('uncaughtException', (e) => {
    stopServer();
    console.error('[uncaughtException]', e);
  });
  process.on('unhandledRejection', (e) => {
    console.error('[unhandledRejection]', e);
  });
}
