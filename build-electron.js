// 打包 Electron 独立窗口版 3.0 → release/历史事件时间线3.0/
// 结构：历史事件时间线.exe（Electron 壳）+ resources/app/（内置 node.exe + 服务 + 前端）
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'release', '历史事件时间线3.0');
const APP = path.join(OUT, 'resources', 'app');
const ELECTRON_DIST = path.join(ROOT, 'node_modules', 'electron', 'dist');

function rimraf(d) { if (fs.existsSync(d)) fs.rmSync(d, { recursive: true, force: true }); }
function dirSize(d) {
  let s = 0;
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const st = fs.statSync(p);
    s += st.isDirectory() ? dirSize(p) : st.size;
  }
  return s;
}

// ---------- 1. 生成图标（朱砂红圆角底 + 白色「史」） ----------
console.log('1/6 生成图标…');
const { createCanvas, GlobalFonts } = require('@napi-rs/canvas');
let fontLoaded = false;
for (const f of ['C:/Windows/Fonts/simkai.ttf', 'C:/Windows/Fonts/STKAITI.TTF', 'C:/Windows/Fonts/simsun.ttc', 'C:/Windows/Fonts/msyh.ttc']) {
  if (fs.existsSync(f)) {
    try { GlobalFonts.registerFromPath(f, 'iconfont'); fontLoaded = true; break; } catch (e) { /* try next */ }
  }
}
const canvas = createCanvas(256, 256);
const ctx = canvas.getContext('2d');
function rr(x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
const grad = ctx.createLinearGradient(0, 0, 256, 256);
grad.addColorStop(0, '#c24a3c');
grad.addColorStop(1, '#96291d');
ctx.fillStyle = grad;
rr(6, 6, 244, 244, 60);
ctx.fill();
ctx.strokeStyle = 'rgba(253,246,236,0.6)';
ctx.lineWidth = 7;
rr(22, 22, 212, 212, 48);
ctx.stroke();
ctx.fillStyle = '#fdf6ec';
ctx.font = fontLoaded ? '150px iconfont' : '150px "Microsoft YaHei"';
ctx.textAlign = 'center';
ctx.textBaseline = 'middle';
ctx.fillText('史', 128, 132);
const png = canvas.toBuffer('image/png');
function pngToIco(p) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0);
  header.writeUInt16LE(1, 2);
  header.writeUInt16LE(1, 4);
  const entry = Buffer.alloc(16);
  entry.writeUInt8(0, 0);
  entry.writeUInt8(0, 1);
  entry.writeUInt8(0, 2);
  entry.writeUInt8(0, 3);
  entry.writeUInt16LE(1, 4);
  entry.writeUInt16LE(32, 6);
  entry.writeUInt32LE(p.length, 8);
  entry.writeUInt32LE(22, 12);
  return Buffer.concat([header, entry, p]);
}
const ico = pngToIco(png);

// ---------- 2. 清理并创建目录 ----------
console.log('2/6 组装目录结构…');
rimraf(OUT);
fs.mkdirSync(APP, { recursive: true });

// ---------- 3. 复制 Electron 运行时（exe + dll + resources） ----------
for (const f of fs.readdirSync(ELECTRON_DIST)) {
  const src = path.join(ELECTRON_DIST, f);
  const dst = path.join(OUT, f);
  if (f === 'electron.exe') {
    fs.copyFileSync(src, path.join(OUT, '历史事件时间线.exe'));
  } else {
    fs.cpSync(src, dst, { recursive: true });
  }
}

// ---------- 4. 复制应用文件到 resources/app ----------
console.log('3/6 复制应用文件…');
for (const f of ['server.js', 'ocr.js']) fs.copyFileSync(path.join(ROOT, f), path.join(APP, f));
fs.cpSync(path.join(ROOT, 'public'), path.join(APP, 'public'), { recursive: true });
fs.cpSync(path.join(ROOT, 'langdata'), path.join(APP, 'langdata'), { recursive: true });
fs.copyFileSync(process.execPath, path.join(APP, 'node.exe'));
fs.writeFileSync(path.join(APP, 'electron-main.js'), fs.readFileSync(path.join(ROOT, 'electron-main.js'), 'utf8'));
fs.writeFileSync(path.join(APP, 'icon.png'), png);
fs.writeFileSync(path.join(APP, 'icon.ico'), ico);

// .env + 固定端口 3001
let env = fs.readFileSync(path.join(ROOT, '.env'), 'utf8');
if (!/^PORT=/m.test(env)) env += '\n# 桌面版端口（与开发版 3000 错开）\nPORT=3001\n';
// 分享版清空 DeepSeek 密钥，使用者自行填写
env = env.replace(/^(DEEPSEEK_API_KEY=).*$/m, '$1');
fs.writeFileSync(path.join(APP, '.env'), env, 'utf8');

fs.writeFileSync(path.join(APP, 'package.json'), JSON.stringify({
  name: 'history-timeline',
  productName: '历史事件时间线',
  version: '3.0.0',
  main: 'electron-main.js',
}, null, 2) + '\n');

// ---------- 5. 复制服务端 node_modules（排除 electron 相关，减小体积） ----------
console.log('4/6 复制依赖…');
const EXCLUDE = new Set(['.bin', '.package-lock.json', 'electron', '@electron', '@types', '.cache', 'node_modules']);
fs.mkdirSync(path.join(APP, 'node_modules'));
for (const f of fs.readdirSync(path.join(ROOT, 'node_modules'))) {
  if (EXCLUDE.has(f)) continue;
  fs.cpSync(path.join(ROOT, 'node_modules', f), path.join(APP, 'node_modules', f), { recursive: true });
}

// ---------- 6. 启动脚本与说明/示例 ----------
console.log('5/6 写入启动脚本、说明与示例…');
fs.writeFileSync(path.join(OUT, '启动.bat'),
  '@echo off\r\ncd /d "%~dp0"\r\nstart "" "历史事件时间线.exe"\r\n', 'utf8');
fs.copyFileSync(path.join(ROOT, '使用说明.txt'), path.join(OUT, '使用说明.txt'));
if (fs.existsSync(path.join(ROOT, '示例'))) {
  fs.cpSync(path.join(ROOT, '示例'), path.join(OUT, '示例'), { recursive: true });
}

console.log('6/6 完成。');
console.log('输出目录：' + OUT);
console.log('总大小：' + (dirSize(OUT) / 1048576).toFixed(1) + ' MB');
