# 历史事件时间线 🕰️

> 把文字自动变成时间线的桌面工具 —— 粘贴历史书章节、简历日记、甚至聊天记录，自动提取日期和事件，生成**时间线 + 中国地图 + 因果图**。

[![GitHub stars](https://img.shields.io/github/stars/firerice-ri/history-timeline-?style=social)](https://github.com/firerice-ri/history-timeline-)
[![GitHub release](https://img.shields.io/github/v/release/firerice-ri/history-timeline-)](https://github.com/firerice-ri/history-timeline-/releases)
[![License](https://img.shields.io/badge/license-MIT-blue.svg)](./LICENSE)

## ✨ 功能亮点

### 🧭 三种模式
| 模式 | 用途 |
|------|------|
| 📜 历史时间线 | 粘贴历史书章节 → 时间轴 + 地图 + 因果图 |
| 👤 个人大事记 | 粘贴简历/日记 → 人生时间轴（自动分类） |
| 💬 关系时间线 | 粘贴聊天记录 → 相识、争吵、甜蜜的情绪叙事线 |

### 📅 强大的日期识别
支持公元/公元前、年号纪年（光绪二十七年→1901年）、民国纪年、中文数字、相对年份，并智能处理倒叙/插叙、排除约数（"六七十年"）、识别著名事件（"卢沟桥事变"→1937年）。

### 🗺️ 地图与历史回放
ECharts 绘制中国地图，事件按地名定位、聚类，战争/开国特色图标，按年份回放历史进程。

### 🤖 AI 能力（DeepSeek）
事件总结、因果分析（关系网络图）、平行时间线推演。

### 🥚 彩蛋模式
生成时间线后，输入「根本就没有这样的历史」→ 推演"假如历史改写"的平行时间线。

### 📄 PDF / TXT 上传
含 OCR 识别扫描件，自动提取文字。

## 🚀 快速开始

### 桌面版（无需安装环境）
从 [Releases](https://github.com/firerice-ri/history-timeline-/releases) 下载 `history-timeline-3.0.zip`，解压后双击 `历史事件时间线.exe` 即可。

### 开发版（需要 Node.js ≥ 20）
```bash
npm install
npm start          # 默认 http://127.0.0.1:3000
```

启用 AI 总结与推演（可选）：
```bash
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY=你的密钥
```

## 🛠️ 技术栈

- **服务端**：Node.js（原生 http 模块，零框架依赖）
- **桌面壳**：Electron（独立窗口，不经浏览器）
- **图表**：ECharts（地图、关系网络、散点、轨迹）
- **PDF/OCR**：pdfjs-dist + tesseract.js + @napi-rs/canvas
- **AI**：DeepSeek API

## 📁 目录结构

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

## 📖 使用说明

详细使用说明见仓库内的 [`使用说明.txt`](./使用说明.txt)，或三个模式的示例文件见 [`示例/`](./示例)。

## 📄 许可证

[MIT](./LICENSE)
