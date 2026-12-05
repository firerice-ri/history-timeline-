# 历史事件时间线

把文字自动变成时间线的桌面工具：粘贴一段文字——历史书章节、简历日记、甚至聊天记录——程序自动识别其中的日期和事件，整理成按时间排序的时间线，还能标注到中国地图上、回放历史进程、分析事件因果，甚至推演"假如历史改写"的平行历史。

## 功能

- **三种模式**
  - 历史时间线：粘贴历史书章节 → 时间轴 + 地图 + 因果图
  - 个人大事记：粘贴简历/日记 → 人生时间轴（学业/工作/家庭/健康/旅行/纪念自动分类）
  - 关系时间线：粘贴聊天记录 → 相识、争吵、甜蜜的情绪叙事线
- **日期识别**：支持公元/公元前、年号纪年（光绪二十七年→1901年）、民国纪年、中文数字、相对年份、倒叙纠偏、约数排除等
- **地图与回放**：ECharts 中国地图、事件聚类、战争/开国图标、按年份回放
- **事件分类彩色标签**：历史（军事/政治/经济/文化/外交）、个人（学业/工作/家庭/健康/旅行/纪念）、关系（甜蜜/平淡/低潮）
- **AI 能力（DeepSeek）**：事件总结、因果分析（关系网络图）、平行时间线推演
- **彩蛋模式**：生成时间线后输入「根本就没有这样的历史」进入平行时间线推演
- **PDF/TXT 上传**：含 OCR 识别扫描件

## 快速开始

### 开发版（需要 Node.js ≥ 20）

```bash
npm install
npm start          # 默认 http://127.0.0.1:3000
```

不填 `DEEPSEEK_API_KEY` 也能用（演示模式）；填入密钥后启用 AI 总结与推演：

```bash
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY=你的密钥
```

### 桌面版（无需安装环境）

见本仓库 [Releases](https://github.com/firerice-ri/history-timeline-/releases) 页面，下载 `history-timeline-3.0.zip`，解压后双击 `历史事件时间线.exe` 即可。

## 技术栈

Node.js（原生 http 服务）· Electron（桌面壳）· ECharts（地图/图表）· pdfjs-dist + tesseract.js + @napi-rs/canvas（PDF/OCR）· DeepSeek API

## 目录结构

```
server.js            本地服务：AI 接口、PDF/OCR、静态文件
ocr.js               OCR 模块
electron-main.js     Electron 主进程
build-desktop.js     1.0 便携版打包
build-electron.js    2.0/3.0 Electron 打包
public/              前端（app.js / index.html / style.css / data / vendor）
langdata/            OCR 中文语言包
示例/                三个模式的示例 TXT
使用说明.txt         详细使用说明
```

## 许可证

MIT
