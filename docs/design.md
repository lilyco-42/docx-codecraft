# DocxCodeCraft 设计与实现原理

## 1. 目标（Goal）
解决工科实训报告、课程设计、毕业论文与软著源代码文档中“逐段复制代码到 Word 耗时、格式错乱、WPS 底纹丢帧、缺少行号与语义高亮”的痛点，提供一个**零上传、纯本地、整篇 `.docx` 一键批量渲染**的 Web 工具与配套 Python CLI。

## 2. 核心架构（Design & Why）

```text
.docx (ZIP) ──▶ JSZip 解包 ──▶ word/document.xml (DOM)
                                   │
                                   ▼
                        detector.ts (代码块识别)
                     跳过图片/中文正文，桥接函数间空行
                                   │
                                   ▼
                       tokenizer.ts (语义分词)
                Highlight.js + Keil C51 硬件寄存器/宏增强
                                   │
                                   ▼
                     ooxml.ts (原生 Word 卡片构建)
          严格按 OOXML XSD 序输出 w:tblBorders / w:tcMar / w:pPr
                                   │
                                   ▼
                 回写 word/document.xml ──▶ 打包导出 .docx
```

### 关键工程决策
1. **100% 浏览器本地处理**：依赖 `JSZip` + 原生 `DOMParser`/`XMLSerializer` + `highlight.js`，用户文档全程不离开本地，无隐私风险且可零成本托管于 GitHub Pages / Cloudflare Pages。
2. **OOXML XSD 严格合规**：Word / WPS / ONLYOFFICE 对表边框与单元格边距的子节点顺序极其敏感，生成层强制遵循 `w:tblBorders (top → left → bottom → right → insideH → insideV)` 与 `w:tcMar (top → left → bottom → right)`，确保输出经 `officecli validate` 校验 `word/document.xml` 为 0 错误。
3. **Keil C51 语义增强**：通用 C 高亮器不认识 `sbit`、`code`、`interrupt`、`P0~P3`、`TMOD`、`TH0` 等 51 单片机专有语法与 SFR 寄存器，因此在 `c51` 模式下叠加独立语义分词层，实现接近 IDE/LSP 级别的着色效果。
4. **双端一致引擎**：Web 端面向自助用户，配套 Python CLI（`cli/docx_codecraft.py`）使用完全一致的检测规则、主题色板与 XSD 渲染逻辑，方便终端批量处理整个目录的 `.docx` 报告。
