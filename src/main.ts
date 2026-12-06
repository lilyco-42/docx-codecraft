import './style.css';
import { LANG_LABELS, type DetectedBlock, type SupportedLang } from './core/detector';
import { cleanBlockLines, parseDocxBuffer, renderDocxWithHighlights, type ParsedDocx, type RenderOptions } from './core/ooxml';
import { createSampleDocx } from './core/sampleDocx';
import { THEME_LIST, THEMES, type CodeTheme } from './core/themes';
import { tokenizeLine } from './core/tokenizer';

interface AppState {
  parsed: ParsedDocx | null;
  blocks: DetectedBlock[];
  options: RenderOptions;
  status: string;
  isExporting: boolean;
}

const state: AppState = {
  parsed: null,
  blocks: [],
  options: {
    themeId: 'vscode-light',
    showLineNumbers: true,
    showHeader: true,
    fontSizePt: 9,
    collapseEmptyLines: true,
  },
  status: '',
  isExporting: false,
};

const ALL_LANGS = Object.keys(LANG_LABELS) as SupportedLang[];

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function renderCodeCardHtml(block: DetectedBlock, opts: RenderOptions): string {
  const theme = THEMES[opts.themeId];
  const cleaned = cleanBlockLines(block.lines, opts.collapseEmptyLines);
  const width = String(Math.max(1, cleaned.length)).length;
  const fontSizePx = Math.round(opts.fontSizePt * 1.333 * 10) / 10;

  const linesHtml = cleaned
    .map((line, i) => {
      const gutter = opts.showLineNumbers
        ? `<span style="color:#${theme.tokens.lineno.color};user-select:none">${escapeHtml(String(i + 1).padStart(width, ' '))} │ </span>`
        : '';
      const tokensHtml = tokenizeLine(line, block.language)
        .map((tok) => {
          const st = theme.tokens[tok.kind];
          const weight = st.bold ? 'font-weight:700;' : '';
          const italic = st.italic ? 'font-style:italic;' : '';
          return `<span style="color:#${st.color};${weight}${italic}">${escapeHtml(tok.text)}</span>`;
        })
        .join('');
      return `<div class="code-line">${gutter}${tokensHtml || ' '}</div>`;
    })
    .join('');

  const headerHtml = opts.showHeader
    ? `<div class="code-card-header" style="background:#${theme.headerBg};color:#${theme.headerFg};border-bottom-color:#${theme.borderColor}">${escapeHtml(block.label)}</div>`
    : '';

  return `
    <div class="code-card-preview" style="border-color:#${theme.borderColor};border-left:3px solid #${theme.accentColor}">
      ${headerHtml}
      <div class="code-card-body" style="background:#${theme.bodyBg};font-size:${fontSizePx}px">
        ${linesHtml}
      </div>
    </div>
  `;
}

async function handleFileLoad(buffer: ArrayBuffer | Uint8Array, fileName: string): Promise<void> {
  try {
    state.status = '正在解析文档并识别代码块...';
    render();
    const parsed = await parseDocxBuffer(buffer, fileName);
    state.parsed = parsed;
    state.blocks = parsed.blocks.map((b) => ({ ...b }));
    state.status = `解析完成：识别到 ${parsed.blocks.length} 个代码块（保留 ${parsed.imageCount} 张图片）`;
    render();
  } catch (err) {
    state.status = `解析失败：${err instanceof Error ? err.message : String(err)}`;
    render();
  }
}

async function handleExport(): Promise<void> {
  if (!state.parsed || state.isExporting) return;
  try {
    state.isExporting = true;
    state.status = '正在生成 OOXML 高亮文档...';
    render();

    const bytes = await renderDocxWithHighlights(state.parsed, state.blocks, state.options);
    const blob = new Blob([bytes as BlobPart], {
      type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const outName = state.parsed.fileName.replace(/\.docx$/i, '') + '_代码高亮.docx';
    a.href = url;
    a.download = outName;
    a.click();
    URL.revokeObjectURL(url);

    const enabledCount = state.blocks.filter((b) => b.enabled).length;
    state.status = `已导出 ${outName}（共渲染 ${enabledCount} 个 IDE 代码卡片）`;
  } catch (err) {
    state.status = `导出失败：${err instanceof Error ? err.message : String(err)}`;
  } finally {
    state.isExporting = false;
    render();
  }
}

function render(): void {
  const root = document.getElementById('app');
  if (!root) return;

  const enabledCount = state.blocks.filter((b) => b.enabled).length;

  const themeCardsHtml = THEME_LIST.map((t: CodeTheme) => {
    const active = state.options.themeId === t.id ? 'active' : '';
    return `
      <div class="theme-card ${active}" data-theme="${t.id}">
        <div>
          <div class="theme-name">${escapeHtml(t.name)}</div>
          <div class="theme-badge">${escapeHtml(t.badge)}</div>
        </div>
        <div class="theme-swatch" style="background:#${t.bodyBg};border-left:4px solid #${t.accentColor}"></div>
      </div>
    `;
  }).join('');

  const mainContentHtml = !state.parsed
    ? `
      <div class="panel empty-state">
        <h2>拖入任意 .docx 实验报告 / 课程设计 / 论文</h2>
        <p>自动识别全文所有 C51、C/C++、Python、Java、Rust、Verilog 等代码块，一键批量渲染为带行号、标题栏与语义配色的原生 Word IDE 代码卡片，保留原文档封面、图片与表格。</p>
      </div>
    `
    : `
      <div class="panel">
        <div class="stats-bar">
          <div class="stats-meta">
            <strong>${escapeHtml(state.parsed.fileName)}</strong> · 共识别 <strong>${state.blocks.length}</strong> 个代码块（已勾选 <strong>${enabledCount}</strong> 个）· 图片 <strong>${state.parsed.imageCount}</strong> 张
          </div>
          <div class="bulk-actions">
            <button class="mini-btn" id="btn-select-all">全选</button>
            <button class="mini-btn" id="btn-select-none">全不选</button>
          </div>
        </div>
        <div class="blocks-feed">
          ${
            state.blocks.length === 0
              ? '<div class="empty-state"><h2>未检测到代码块</h2><p>请确认文档中代码为正文文本而非截图。</p></div>'
              : state.blocks
                  .map(
                    (b, idx) => `
                <div class="block-wrapper ${b.enabled ? '' : 'disabled'}">
                  <div class="block-toolbar">
                    <input type="checkbox" data-toggle-block="${idx}" ${b.enabled ? 'checked' : ''} />
                    <input class="block-label-input" type="text" data-label-block="${idx}" value="${escapeHtml(b.label)}" />
                    <select class="block-lang-select" data-lang-block="${idx}">
                      ${ALL_LANGS.map((l) => `<option value="${l}" ${b.language === l ? 'selected' : ''}>${LANG_LABELS[l]}</option>`).join('')}
                    </select>
                    <span class="block-line-count">${cleanBlockLines(b.lines, state.options.collapseEmptyLines).length} 行</span>
                  </div>
                  ${renderCodeCardHtml(b, state.options)}
                </div>
              `,
                  )
                  .join('')
          }
        </div>
      </div>
    `;

  root.innerHTML = `
    <header class="topbar">
      <div class="brand">
        <div class="brand-mark">&lt;/&gt;</div>
        <div>
          <h1>DocxCodeCraft</h1>
          <span>Word (.docx) 代码块批量语义高亮与 IDE 卡片渲染引擎</span>
        </div>
      </div>
      <div class="privacy-pill">100% 浏览器本地处理 · 文档不上传</div>
    </header>

    <main class="layout">
      <aside class="sidebar">
        <div class="panel">
          <div class="section-label">1. 导入文档</div>
          <div class="dropzone" id="dropzone">
            <div class="dropzone-title">点击或拖拽 .docx 到这里</div>
            <div class="dropzone-sub">兼容 Word / WPS / ONLYOFFICE</div>
            <input type="file" id="file-input" accept=".docx" hidden />
          </div>
          <button class="demo-btn" id="btn-demo">载入内置示例报告体验</button>
        </div>

        <div class="panel">
          <div class="section-label">2. 高亮主题</div>
          <div class="theme-grid">${themeCardsHtml}</div>
        </div>

        <div class="panel">
          <div class="section-label">3. 排版选项</div>
          <div class="options-list">
            <label class="opt-row">
              <span>显示代码行号</span>
              <input type="checkbox" id="opt-lineno" ${state.options.showLineNumbers ? 'checked' : ''} />
            </label>
            <label class="opt-row">
              <span>显示顶部标题栏</span>
              <input type="checkbox" id="opt-header" ${state.options.showHeader ? 'checked' : ''} />
            </label>
            <label class="opt-row">
              <span>合并多余空行</span>
              <input type="checkbox" id="opt-collapse" ${state.options.collapseEmptyLines ? 'checked' : ''} />
            </label>
            <label class="opt-row">
              <span>代码字号</span>
              <select id="opt-fontsize">
                ${[8.5, 9, 9.5, 10]
                  .map((pt) => `<option value="${pt}" ${state.options.fontSizePt === pt ? 'selected' : ''}>${pt} pt</option>`)
                  .join('')}
              </select>
            </label>
          </div>
        </div>

        <div class="panel">
          <button class="export-btn" id="btn-export" ${!state.parsed || enabledCount === 0 || state.isExporting ? 'disabled' : ''}>
            ${state.isExporting ? '正在生成...' : `导出高亮 .docx（${enabledCount} 个代码块）`}
          </button>
          <div class="status-toast">${escapeHtml(state.status)}</div>
        </div>
      </aside>

      <section>${mainContentHtml}</section>
    </main>
  `;

  bindEvents();
}

function bindEvents(): void {
  const dropzone = document.getElementById('dropzone');
  const fileInput = document.getElementById('file-input') as HTMLInputElement | null;

  dropzone?.addEventListener('click', () => fileInput?.click());
  dropzone?.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropzone.classList.add('dragover');
  });
  dropzone?.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone?.addEventListener('drop', async (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file && file.name.toLowerCase().endsWith('.docx')) {
      await handleFileLoad(await file.arrayBuffer(), file.name);
    }
  });
  fileInput?.addEventListener('change', async () => {
    const file = fileInput.files?.[0];
    if (file) {
      await handleFileLoad(await file.arrayBuffer(), file.name);
    }
  });

  document.getElementById('btn-demo')?.addEventListener('click', async () => {
    const sample = await createSampleDocx();
    await handleFileLoad(sample, '示例_单片机与嵌入式实训报告.docx');
  });

  document.querySelectorAll<HTMLElement>('[data-theme]').forEach((el) => {
    el.addEventListener('click', () => {
      const id = el.dataset.theme as CodeTheme['id'];
      state.options.themeId = id;
      render();
    });
  });

  document.getElementById('opt-lineno')?.addEventListener('change', (e) => {
    state.options.showLineNumbers = (e.target as HTMLInputElement).checked;
    render();
  });
  document.getElementById('opt-header')?.addEventListener('change', (e) => {
    state.options.showHeader = (e.target as HTMLInputElement).checked;
    render();
  });
  document.getElementById('opt-collapse')?.addEventListener('change', (e) => {
    state.options.collapseEmptyLines = (e.target as HTMLInputElement).checked;
    render();
  });
  document.getElementById('opt-fontsize')?.addEventListener('change', (e) => {
    state.options.fontSizePt = Number((e.target as HTMLSelectElement).value);
    render();
  });

  document.getElementById('btn-select-all')?.addEventListener('click', () => {
    state.blocks.forEach((b) => (b.enabled = true));
    render();
  });
  document.getElementById('btn-select-none')?.addEventListener('click', () => {
    state.blocks.forEach((b) => (b.enabled = false));
    render();
  });

  document.querySelectorAll<HTMLInputElement>('[data-toggle-block]').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.toggleBlock);
      state.blocks[idx].enabled = el.checked;
      render();
    });
  });
  document.querySelectorAll<HTMLInputElement>('[data-label-block]').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.labelBlock);
      state.blocks[idx].label = el.value;
      render();
    });
  });
  document.querySelectorAll<HTMLSelectElement>('[data-lang-block]').forEach((el) => {
    el.addEventListener('change', () => {
      const idx = Number(el.dataset.langBlock);
      state.blocks[idx].language = el.value as SupportedLang;
      render();
    });
  });

  document.getElementById('btn-export')?.addEventListener('click', handleExport);
}

render();
