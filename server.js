const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '127.0.0.1';

const API_KEY = (process.env.DEEPSEEK_API_KEY || '').trim();
const BASE_URL = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const MODEL = process.env.DEEPSEEK_MODEL || 'deepseek-chat';

const PUBLIC_DIR = path.join(__dirname, 'public');
const OCR_SCALE = Number(process.env.OCR_SCALE) || 4;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
};

function sendJSON(res, status, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(body);
}

function readBody(req, maxSize = 5_000_000) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxSize) {
        req.destroy();
        reject(new Error('请求体过大'));
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// ---------- AI 总结 ----------

const SYSTEM_PROMPT = [
  '你是一名严谨的历史编辑。用户会给你若干从历史书章节中提取出的事件片段，每个片段都标注了它所处的位置（date 字段）。',
  '请为每个片段生成：',
  '1) title：简洁的事件标题，不超过 12 个字；',
  '2) summary：一句话总结该事件，不超过 40 个字。',
  '严格按 JSON 返回，格式为 {"results":[{"id":<原id>,"title":"...","summary":"..."}]}，',
  '顺序必须与输入一致，id 保持原样，不要输出任何多余文字或解释。',
].join('\n');

// 统一的 DeepSeek 调用：传入 system/user 文案与温度，返回解析后的 JSON（自动重试 3 次）
async function chatJSON(system, user, temperature) {
  let lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const resp = await fetch(`${BASE_URL}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${API_KEY}`,
        },
        body: JSON.stringify({
          model: MODEL,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
          temperature,
          response_format: { type: 'json_object' },
          max_tokens: 8000,
        }),
        signal: AbortSignal.timeout(120000),
      });
      if (!resp.ok) {
        const text = await resp.text();
        throw new Error(`DeepSeek API ${resp.status}: ${text.slice(0, 200)}`);
      }
      const data = await resp.json();
      let content = (data.choices && data.choices[0] && data.choices[0].message && data.choices[0].message.content) || '';
      content = content.replace(/^```(?:json)?\s*/i, '').replace(/```\s*$/, '').trim();
      return JSON.parse(content);
    } catch (e) {
      lastErr = e;
      if (attempt < 2) await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
    }
  }
  throw lastErr;
}

async function summarizeWithDeepSeek(events) {
  const trimmed = events.map((e) => ({ id: e.id, date: e.date, text: e.text.slice(0, 600) }));
  const userContent = JSON.stringify({ events: trimmed });
  const parsed = await chatJSON(SYSTEM_PROMPT, userContent, 0.3);
  if (!parsed.results || !Array.isArray(parsed.results)) throw new Error('响应缺少 results 数组');
  return parsed;
}

function demoSummarize(events) {
  return {
    mode: 'demo',
    results: events.map((e) => {
      const text = e.text.trim();
      const title = text.length > 12 ? text.slice(0, 12) + '…' : text;
      return { id: e.id, title, summary: text };
    }),
  };
}

async function handleSummarize(req, res) {
  let raw;
  try {
    raw = await readBody(req);
  } catch {
    return sendJSON(res, 413, { error: '请求体过大' });
  }
  let payload;
  try {
    payload = JSON.parse(raw.toString('utf8') || '{}');
  } catch {
    return sendJSON(res, 400, { error: '无效的 JSON 请求' });
  }
  const events = (Array.isArray(payload.events) ? payload.events : [])
    .filter((e) => e && e.id != null && typeof e.text === 'string' && e.text.trim())
    .slice(0, 500);
  if (events.length === 0) {
    return sendJSON(res, 400, { error: '没有可总结的事件' });
  }
  if (!API_KEY) {
    return sendJSON(res, 200, demoSummarize(events));
  }
  try {
    const parsed = await summarizeWithDeepSeek(events);
    const map = new Map((parsed.results || []).map((r) => [r.id, r]));
    const results = events.map((e) => {
      const r = map.get(e.id) || {};
      return {
        id: e.id,
        title: (r.title || '').trim() || e.text.slice(0, 12),
        summary: (r.summary || '').trim() || e.text,
      };
    });
    return sendJSON(res, 200, { mode: 'ai', results });
  } catch (err) {
    return sendJSON(res, 502, { error: 'AI 调用失败：' + err.message });
  }
}

// ---------- AI 因果分析 ----------

const CAUSAL_SYSTEM_PROMPT = [
  '你是一名严谨的历史研究者。用户会给你一条按时间排序的历史事件列表（每条含 序号、日期、标题、简述）。',
  '请找出其中重要且直接的「前因后果」关系：某个事件直接导致、引发或深刻影响了后来的另一个事件。',
  '只输出有把握、直接、重要的因果链；不要臆造，不要把单纯的时间先后当作因果。',
  '严格按 JSON 返回：{"relations":[{"from":<序号>,"to":<序号>,"reason":"一句话说明因果"}]}，from 必须小于 to，不要输出任何多余文字或解释。',
].join('\n');

async function analyzeCausality(events) {
  const lines = events.map((e, i) => `${i + 1}. ${e.date} ${e.title}：${e.summary}`).join('\n');
  const parsed = await chatJSON(CAUSAL_SYSTEM_PROMPT, lines, 0.3);
  if (!parsed.relations || !Array.isArray(parsed.relations)) throw new Error('响应缺少 relations 数组');
  return parsed.relations;
}

async function handleCausality(req, res) {
  let raw;
  try { raw = await readBody(req); } catch { return sendJSON(res, 413, { error: '请求体过大' }); }
  let payload;
  try { payload = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJSON(res, 400, { error: '无效的 JSON 请求' }); }
  const events = (Array.isArray(payload.events) ? payload.events : [])
    .filter((e) => e && typeof e.title === 'string' && e.title.trim())
    .slice(0, 150)
    .map((e) => ({ date: e.date || '', title: (e.title || '').slice(0, 20), summary: (e.summary || '').slice(0, 40) }));
  if (events.length < 2) return sendJSON(res, 400, { error: '事件太少，至少需要 2 个事件' });
  if (!API_KEY) return sendJSON(res, 200, { relations: [] });
  try {
    const relations = await analyzeCausality(events);
    const valid = [];
    const seen = new Set();
    for (const r of relations) {
      const from = Number(r.from);
      const to = Number(r.to);
      if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
      if (from < 1 || to < 1 || from > events.length || to > events.length) continue;
      if (from === to) continue;
      const key = from + '-' + to;
      if (seen.has(key)) continue;
      seen.add(key);
      valid.push({ from: from - 1, to: to - 1, reason: String(r.reason || '').slice(0, 40) });
    }
    return sendJSON(res, 200, { relations: valid });
  } catch (err) {
    return sendJSON(res, 502, { error: 'AI 调用失败：' + err.message });
  }
}

// ---------- AI 平行时间线（彩蛋：假设改写某事件） ----------

const PARALLEL_SYSTEM_PROMPT = [
  '你是一名天马行空的历史小说家，擅长写「假如历史改写」的架空故事。用户会给你：',
  '1) 一条按时间排序的历史事件时间线（每条含 序号、日期、标题、简述）；',
  '2) 一个「改变点」：用户想改写其中第几条事件，以及改写成什么样。',
  '请大胆推演一条「平行时间线」，并把它写成一篇完整的故事。规则：',
  '- 改变点之前的事件原样保留；改变点本身按用户描述改写；',
  '- 改变点之后的历史可以全面改写：事件替换、推迟、取消，人物命运翻转，王朝更替，跨时代戏剧转折，越精彩越大胆越好；',
  '- 时间顺序递增，日期沿用原时间线里的纪年方式。',
  '输出两样东西：',
  '1) story：一篇 200~400 字的「平行历史故事」短文，要有起承转合——',
  '   起＝改变点发生，承＝连锁反应展开，转＝关键转折或意外，合＝结局落定；用小说笔法写，有画面感和悬念；',
  '2) results：改写后的完整事件时间线（含改写点之前原样 + 之后推演），每条 {date,title,summary}，summary 约 50 字内。',
  '严格按 JSON 返回：{"story":"...","results":[{"date":"...","title":"...","summary":"..."}]}，',
  '不要输出任何多余文字或解释。',
].join('\n');

async function generateParallel(events, changeIdx, changeDesc) {
  const lines = events.map((e, i) => `${i + 1}. ${e.date} ${e.title}：${e.summary}`).join('\n');
  const changed = events[changeIdx];
  const userContent = [
    '原时间线：',
    lines,
    '',
    `改变点：第 ${changeIdx + 1} 条「${changed.title}」`,
    `改写成：${changeDesc}`,
  ].join('\n');
  const parsed = await chatJSON(PARALLEL_SYSTEM_PROMPT, userContent, 1.2);
  if (!parsed.results || !Array.isArray(parsed.results)) throw new Error('响应缺少 results 数组');
  const story = typeof parsed.story === 'string' ? parsed.story.trim() : '';
  const results = parsed.results
    .filter((r) => r && typeof r.title === 'string' && r.title.trim())
    .map((r) => ({ date: String(r.date || ''), title: String(r.title).slice(0, 24), summary: String(r.summary || '').slice(0, 100) }));
  return { story, results };
}

async function handleParallel(req, res) {
  let raw;
  try { raw = await readBody(req); } catch { return sendJSON(res, 413, { error: '请求体过大' }); }
  let payload;
  try { payload = JSON.parse(raw.toString('utf8') || '{}'); } catch { return sendJSON(res, 400, { error: '无效的 JSON 请求' }); }
  const events = (Array.isArray(payload.events) ? payload.events : [])
    .filter((e) => e && typeof e.title === 'string' && e.title.trim())
    .slice(0, 150);
  if (events.length < 2) return sendJSON(res, 400, { error: '事件太少，至少需要 2 个事件' });
  const changeIdx = Number(payload.changeIdx);
  if (!Number.isInteger(changeIdx) || changeIdx < 0 || changeIdx >= events.length) {
    return sendJSON(res, 400, { error: '改变点无效' });
  }
  const changeDesc = String(payload.changeDesc || '').trim();
  if (!changeDesc) return sendJSON(res, 400, { error: '请描述事件如何改变' });
  if (!API_KEY) {
    const results = events.map((e, i) => ({
      date: e.date, title: e.title, summary: e.summary,
      changed: i === changeIdx, future: i > changeIdx,
    }));
    return sendJSON(res, 200, { mode: 'demo', story: '', results });
  }
  try {
    const { story, results } = await generateParallel(events, changeIdx, changeDesc);
    return sendJSON(res, 200, { mode: 'ai', story, results });
  } catch (err) {
    return sendJSON(res, 502, { error: 'AI 调用失败：' + err.message });
  }
}

// ---------- PDF 上传与 OCR ----------

const sessions = new Map(); // id -> { data, doc, factory, hasTextLayer, textLayer, createdAt }

function sweepSessions() {
  const now = Date.now();
  for (const [id, s] of sessions) {
    if (now - s.createdAt > 30 * 60 * 1000) {
      try { s.doc && s.doc.destroy(); } catch { /* ignore */ }
      sessions.delete(id);
    }
  }
}

async function handlePdfUpload(req, res) {
  let buf;
  try {
    buf = await readBody(req, 300 * 1024 * 1024);
  } catch {
    return sendJSON(res, 413, { error: '文件过大' });
  }
  if (!buf.length) return sendJSON(res, 400, { error: '空文件' });

  const ocr = require('./ocr');
  const data = new Uint8Array(buf);
  let doc, factory;
  try {
    ({ doc, factory } = await ocr.loadDocument(data));
  } catch (e) {
    console.error('[pdf] 解析失败:', e.message);
    return sendJSON(res, 400, { error: '无法解析 PDF：' + e.message });
  }
  const pageCount = doc.numPages;
  // 抽样前 20 页判断是否有文字层（避免全量提取）
  const sample = await ocr.extractTextRange(doc, 1, Math.min(20, pageCount));
  const hasTextLayer = sample.replace(/\s+/g, '').length > 500;
  console.log(`[pdf] 上传成功 ${(buf.length / 1048576).toFixed(1)}MB，${pageCount} 页，hasTextLayer=${hasTextLayer}`);

  const id = crypto.randomBytes(8).toString('hex');
  sessions.set(id, { data, doc, factory, hasTextLayer, createdAt: Date.now() });
  sweepSessions();
  return sendJSON(res, 200, { id, pageCount, hasTextLayer });
}

async function handlePdfText(req, res, id, url) {
  const s = sessions.get(id);
  if (!s) return sendJSON(res, 404, { error: '会话不存在或已过期' });
  const from = Math.max(1, parseInt(url.searchParams.get('from'), 10) || 1);
  const to = Math.min(s.doc.numPages, parseInt(url.searchParams.get('to'), 10) || s.doc.numPages);
  if (from > to) return sendJSON(res, 400, { error: '页码范围无效' });
  try {
    const ocr = require('./ocr');
    const text = await ocr.extractTextRange(s.doc, from, to);
    return sendJSON(res, 200, { text });
  } catch (e) {
    return sendJSON(res, 500, { error: '提取文字层失败：' + e.message });
  }
}

async function handlePdfOcr(req, res, id, url) {
  const s = sessions.get(id);
  if (!s) {
    console.error('[ocr] 会话不存在:', id);
    return sendJSON(res, 404, { error: '会话不存在或已过期' });
  }
  const page = Number(url.searchParams.get('page'));
  if (!Number.isInteger(page) || page < 1 || page > s.doc.numPages) {
    return sendJSON(res, 400, { error: `页码无效（1-${s.doc.numPages}）` });
  }
  try {
    const ocr = require('./ocr');
    const png = await ocr.renderPagePng(s.doc, s.factory, page, OCR_SCALE);
    const text = await ocr.ocrPng(png);
    console.log(`[ocr] 第 ${page} 页 OK（${(text || '').length} 字）`);
    return sendJSON(res, 200, { page, text });
  } catch (e) {
    console.error(`[ocr] 第 ${page} 页失败:`, e.message);
    return sendJSON(res, 500, { error: 'OCR 失败：' + e.message });
  }
}

function handlePdfClose(req, res, id) {
  const s = sessions.get(id);
  if (s) {
    try { s.doc && s.doc.destroy(); } catch { /* ignore */ }
    sessions.delete(id);
  }
  return sendJSON(res, 200, { ok: true });
}

// ---------- 静态文件 ----------

function serveStatic(req, res, pathname) {
  const rel = pathname === '/' ? '/index.html' : pathname;
  let filePath;
  try {
    filePath = path.normalize(path.join(PUBLIC_DIR, decodeURIComponent(rel)));
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  if (filePath !== PUBLIC_DIR && !filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }
  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = { 'Content-Type': MIME[ext] || 'application/octet-stream' };
    if (ext === '.html' || ext === '.css' || ext === '.js') headers['Cache-Control'] = 'no-store';
    res.writeHead(200, headers);
    res.end(data);
  });
}

const server = http.createServer((req, res) => {
  let url;
  try {
    url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }
  const pathname = url.pathname;

  if (pathname.startsWith('/api/')) console.log(`[req] ${req.method} ${req.url}`);

  if (req.method === 'POST' && pathname === '/api/summarize') return handleSummarize(req, res);
  if (req.method === 'POST' && pathname === '/api/causality') return handleCausality(req, res);
  if (req.method === 'POST' && pathname === '/api/parallel') return handleParallel(req, res);
  if (req.method === 'POST' && pathname === '/api/pdf') return handlePdfUpload(req, res);

  let m;
  if ((m = pathname.match(/^\/api\/pdf\/([0-9a-f]+)\/text$/)) && req.method === 'GET') {
    return handlePdfText(req, res, m[1], url);
  }
  if ((m = pathname.match(/^\/api\/pdf\/([0-9a-f]+)\/ocr$/)) && req.method === 'POST') {
    return handlePdfOcr(req, res, m[1], url);
  }
  if ((m = pathname.match(/^\/api\/pdf\/([0-9a-f]+)\/close$/)) && req.method === 'POST') {
    return handlePdfClose(req, res, m[1]);
  }

  if (req.method === 'GET') return serveStatic(req, res, pathname);
  res.writeHead(405);
  res.end('Method Not Allowed');
});

server.on('error', (e) => {
  console.error('[启动失败]', e.code === 'EADDRINUSE' ? `端口 ${PORT} 已被占用` : e.message);
  process.exit(1);
});

server.listen(PORT, HOST, () => {
  const url = `http://${HOST}:${PORT}`;
  console.log(`历史事件时间线已启动：${url}`);
  if (API_KEY) {
    console.log(`DeepSeek 模型：${MODEL}（已配置 API Key）`);
  } else {
    console.log('未配置 DEEPSEEK_API_KEY，当前为演示模式（不调用 AI，总结为原文截取）');
  }
  if (process.argv.includes('--open')) {
    try {
      const open = process.platform === 'win32'
        ? `start "" "${url}"`
        : process.platform === 'darwin' ? `open "${url}"` : `xdg-open "${url}"`;
      require('child_process').exec(open);
      console.log('已尝试在浏览器中打开。关闭本窗口即可退出程序。');
    } catch (e) { /* 忽略 */ }
  }
});

process.on('uncaughtException', (e) => console.error('[uncaughtException]', e));
process.on('unhandledRejection', (e) => console.error('[unhandledRejection]', e));
