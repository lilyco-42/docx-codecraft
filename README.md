# DocxCodeCraft

> **Word (`.docx`) 代码块批量自动识别 + LSP 语义高亮 + IDE 卡片渲染引擎（纯前端 Web + 配套 Python CLI）**

专为工科实训报告、课程设计、毕业论文与软著代码排版打造：
- **100% 本地处理**：浏览器端纯前端（JSZip + Highlight.js + C51 语义增强 + 原生 OOXML 生成），文档不上传服务器，零后端运维成本；
- **整篇批量识别**：自动扫描 `.docx` 内全部代码块（支持 C51 / C / C++ / Python / Java / Rust / JS / TS / SQL / Verilog / Shell），无需逐段手动复制粘贴；
- **原生 Word IDE 代码卡片**：带顶部语言/模块标题栏（支持跨页重复表头）、行号、左蓝竖线强调、等宽字体与三套主题（`VS Code Light+` / `GitHub Dark` / `学术极简`）；
- **零破坏导出**：完整保留原文档封面、图片、原表格、页眉页脚与样式，输出通过 OpenXML (`officecli validate`) 严格校验，兼容 Word / WPS / ONLYOFFICE。

---

## 快速启动（Web 版）

```bash
cd /home/lilyco/docx-codecraft
npm run dev       # 本地开发预览（http://localhost:5173）
npm run build     # 生成纯静态产物到 dist/（可直接部署 Cloudflare Pages / Vercel / GitHub Pages）
npm test          # 运行核心引擎与真实 .docx 端到端测试
```

## 批量接单 / 终端用法（Python CLI）

```bash
# 单文件处理（默认 VS Code Light+）
./cli/docx_codecraft.py 报告.docx

# 暗色主题 + 去掉行号
./cli/docx_codecraft.py 报告.docx -o 成品.docx --theme github-dark --no-lineno

# 批量处理整个文件夹下的所有 .docx
./cli/docx_codecraft.py ./待排版报告目录/ --theme academic-minimal --font-size 9.5
```

## 零成本部署（上线即用）
将 `dist/` 目录直接拖入 **Cloudflare Pages** / **Vercel** / **GitHub Pages** 即可免费托管，无服务器费用。
