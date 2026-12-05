// 打包为便携式桌面程序：release/历史事件时间线/
// 自带 node.exe，目标电脑无需安装 Node，双击「启动.bat」即可运行
const fs = require('fs');
const path = require('path');

const ROOT = __dirname;
const OUT = path.join(ROOT, 'release', '历史事件时间线');
const nodeExe = process.execPath;

// 需要复制的文件与目录
const COPY_FILES = ['server.js', 'ocr.js', '.env'];
const COPY_DIRS = ['public', 'langdata', 'node_modules'];

function rimraf(dir) {
  if (fs.existsSync(dir)) fs.rmSync(dir, { recursive: true, force: true });
}

console.log('1/4 清理输出目录…');
rimraf(OUT);
fs.mkdirSync(OUT, { recursive: true });

console.log('2/4 复制运行时 node.exe（' + nodeExe + '）…');
fs.copyFileSync(nodeExe, path.join(OUT, 'node.exe'));

console.log('3/4 复制项目文件…');
for (const f of COPY_FILES) {
  const src = path.join(ROOT, f);
  if (fs.existsSync(src)) fs.copyFileSync(src, path.join(OUT, f));
}
for (const d of COPY_DIRS) {
  const src = path.join(ROOT, d);
  if (fs.existsSync(src)) fs.cpSync(src, path.join(OUT, d), { recursive: true });
}

// 桌面版固定端口 3001，避免与开发版(3000)同时运行冲突
const envPath = path.join(OUT, '.env');
if (fs.existsSync(envPath)) {
  let env = fs.readFileSync(envPath, 'utf8');
  if (!/^PORT=/m.test(env)) env += '\n# 桌面版端口（与开发版 3000 错开，避免冲突）\nPORT=3001\n';
  fs.writeFileSync(envPath, env, 'utf8');
}

console.log('4/4 写入启动脚本与说明…');
// 启动脚本：内容保持纯 ASCII + CRLF，避免 cmd 解析乱码
const bat = [
  '@echo off',
  'cd /d "%~dp0"',
  'chcp 65001 >nul',
  'title History Timeline',
  'echo ================================================',
  'echo   History Timeline - starting...',
  'echo   The browser will open automatically.',
  'echo   Close this window to stop the program.',
  'echo ================================================',
  '.\\node.exe --env-file=.env server.js --open',
  'echo.',
  'echo Program stopped.',
  'pause',
  '',
].join('\r\n');
fs.writeFileSync(path.join(OUT, '启动.bat'), bat, 'utf8');

const readme = [
  '历史事件时间线 · 桌面版 1.0',
  '',
  '【怎么用】',
  '1. 双击「启动.bat」；',
  '2. 稍等片刻，会自动打开浏览器并进入程序；',
  '3. 用完直接关闭这个黑色窗口即可退出程序。',
  '',
  '【说明】',
  '- 本文件夹已自带 Node 运行环境，目标电脑无需安装任何东西；',
  '- 整个文件夹不要只拷贝单个文件，需要整体复制使用；',
  '- AI 总结用的 DeepSeek 密钥存在 .env 文件里，请勿把本文件夹公开分享（否则别人会消耗你的额度）；',
  '  如需分享，请删除或清空 .env 里的 DEEPSEEK_API_KEY（程序会进入演示模式）。',
  '- 若浏览器没有自动打开，请手动访问 http://127.0.0.1:3000 。',
  '',
  '【常见问题】',
  '- 端口被占用：编辑 .env，加一行 PORT=3001，重启即可。',
  '- 想改回开发模式：保留原项目目录即可，网站源码仍在，可继续修改实验。',
  '',
].join('\r\n');
fs.writeFileSync(path.join(OUT, '使用说明.txt'), readme, 'utf8');

// 统计大小
function dirSize(d) {
  let s = 0;
  for (const f of fs.readdirSync(d)) {
    const p = path.join(d, f);
    const st = fs.statSync(p);
    s += st.isDirectory() ? dirSize(p) : st.size;
  }
  return s;
}
const mb = (dirSize(OUT) / 1048576).toFixed(1);
console.log('\n打包完成：' + OUT);
console.log('总大小：' + mb + ' MB');
