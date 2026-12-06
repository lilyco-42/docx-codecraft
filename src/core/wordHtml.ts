import type { SupportedLang } from './detector';
import { cleanBlockLines, type RenderOptions } from './ooxml';
import { THEMES } from './themes';
import { tokenizeLine } from './tokenizer';

function escapeHtmlPreserveSpaces(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/ /g, '&nbsp;')
    .replace(/\t/g, '&nbsp;&nbsp;&nbsp;&nbsp;');
}

export interface QuickSnippetInput {
  code: string;
  language: SupportedLang;
  label: string;
}

/**
 * Generates an inline-styled HTML table tailored for Microsoft Word & WPS clipboard paste.
 * Uses explicit bgcolor + inline CSS + &nbsp; indentation so shading, left accent bar,
 * line numbers, and token colors survive Word/WPS HTML-to-OOXML conversion intact.
 */
export function buildWordClipboardHtml(input: QuickSnippetInput, opts: RenderOptions): string {
  const theme = THEMES[opts.themeId];
  const rawLines = input.code.replace(/\r\n/g, '\n').split('\n');
  const cleaned = cleanBlockLines(rawLines, opts.collapseEmptyLines);
  const width = String(Math.max(1, cleaned.length)).length;
  const headerPt = Math.max(7.5, opts.fontSizePt - 1);
  const linenoPt = Math.max(7, opts.fontSizePt - 0.5);
  const fontStack = "Consolas,'Courier New','Microsoft YaHei',monospace";

  const headerRow = opts.showHeader
    ? `<tr><td bgcolor="#${theme.headerBg}" style="background-color:#${theme.headerBg};color:#${theme.headerFg};padding:4pt 9pt;border-bottom:1px solid #${theme.borderColor};font-family:${fontStack};font-size:${headerPt}pt;font-weight:bold;">${escapeHtmlPreserveSpaces(input.label)}</td></tr>`
    : '';

  const linesHtml = cleaned
    .map((line, i) => {
      const gutter = opts.showLineNumbers
        ? `<span style="color:#${theme.tokens.lineno.color};font-size:${linenoPt}pt;">${escapeHtmlPreserveSpaces(`${String(i + 1).padStart(width, ' ')} │ `)}</span>`
        : '';
      const tokensHtml = tokenizeLine(line, input.language)
        .map((tok) => {
          const st = theme.tokens[tok.kind];
          const b = st.bold ? 'font-weight:bold;' : '';
          const it = st.italic ? 'font-style:italic;' : '';
          return `<span style="color:#${st.color};${b}${it}">${escapeHtmlPreserveSpaces(tok.text)}</span>`;
        })
        .join('');
      return `<p style="margin:0;padding:0;line-height:1.25;font-family:${fontStack};font-size:${opts.fontSizePt}pt;">${gutter}${tokensHtml || '&nbsp;'}</p>`;
    })
    .join('');

  return `<!--StartFragment--><table cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;border:1px solid #${theme.borderColor};border-left:3pt solid #${theme.accentColor};mso-table-lspace:0pt;mso-table-rspace:0pt;">${headerRow}<tr><td bgcolor="#${theme.bodyBg}" style="background-color:#${theme.bodyBg};padding:6pt 9pt;">${linesHtml}</td></tr></table><!--EndFragment-->`;
}

export async function copyHtmlToClipboard(html: string, plainText: string): Promise<void> {
  if (typeof navigator !== 'undefined' && navigator.clipboard && typeof ClipboardItem !== 'undefined') {
    const item = new ClipboardItem({
      'text/html': new Blob([html], { type: 'text/html' }),
      'text/plain': new Blob([plainText], { type: 'text/plain' }),
    });
    await navigator.clipboard.write([item]);
    return;
  }

  // Fallback for older browsers or non-HTTPS local preview
  const container = document.createElement('div');
  container.style.position = 'fixed';
  container.style.left = '-9999px';
  container.style.top = '0';
  container.innerHTML = html;
  document.body.appendChild(container);

  const range = document.createRange();
  range.selectNodeContents(container);
  const sel = window.getSelection();
  sel?.removeAllRanges();
  sel?.addRange(range);
  document.execCommand('copy');
  sel?.removeAllRanges();
  document.body.removeChild(container);
}
