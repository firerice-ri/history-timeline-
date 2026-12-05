const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const pdfjsLib = require('pdfjs-dist/legacy/build/pdf.js');
const { createWorker } = require('tesseract.js');

const LANG_PATH = path.join(__dirname, 'langdata');

class NodeCanvasFactory {
  create(width, height) {
    const canvas = createCanvas(width, height);
    const context = canvas.getContext('2d');
    return { canvas, context };
  }
  reset(canvasAndContext, width, height) {
    canvasAndContext.canvas.width = width;
    canvasAndContext.canvas.height = height;
  }
  destroy(canvasAndContext) {
    canvasAndContext.canvas.width = 0;
    canvasAndContext.canvas.height = 0;
  }
}

async function loadDocument(data) {
  const factory = new NodeCanvasFactory();
  const doc = await pdfjsLib.getDocument({ data, disableWorker: true, canvasFactory: factory }).promise;
  return { doc, factory };
}

// 提取指定页码范围 [from, to]（含两端）的文字层内容
async function extractTextRange(doc, from, to) {
  let text = '';
  for (let i = from; i <= to; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    text += content.items.map((it) => it.str).join(' ') + '\n';
  }
  return text;
}

async function renderPagePng(doc, factory, pageNumber, scale) {
  const page = await doc.getPage(pageNumber);
  const viewport = page.getViewport({ scale });
  const { canvas, context } = factory.create(viewport.width, viewport.height);
  await page.render({ canvasContext: context, viewport }).promise;
  const png = canvas.toBuffer('image/png');
  factory.destroy({ canvas, context });
  return png;
}

let workerPromise = null;
function getOcrWorker() {
  if (!workerPromise) {
    workerPromise = createWorker('chi_sim', 1, { langPath: LANG_PATH, gzip: true, cacheMethod: 'none' });
  }
  return workerPromise;
}

async function ocrPng(png) {
  const worker = await getOcrWorker();
  const { data } = await worker.recognize(png);
  return data.text || '';
}

module.exports = { loadDocument, extractTextRange, renderPagePng, ocrPng };
