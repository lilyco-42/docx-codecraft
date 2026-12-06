import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseDocxBuffer, renderDocxWithHighlights } from '../src/core/ooxml';
import { createSampleDocx } from '../src/core/sampleDocx';
import { tokenizeLine } from '../src/core/tokenizer';
import { buildWordClipboardHtml } from '../src/core/wordHtml';

describe('DocxCodeCraft core engine', () => {
  it('detects C51, Python, and Rust blocks in sample docx and renders valid docx bytes', async () => {
    const sample = await createSampleDocx();
    const parsed = await parseDocxBuffer(sample, 'sample.docx');
    expect(parsed.blocks.length).toBe(3);
    expect(parsed.blocks.map((b) => b.language)).toEqual(['c51', 'python', 'rust']);

    const out = await renderDocxWithHighlights(parsed, parsed.blocks, {
      themeId: 'vscode-light',
      showLineNumbers: true,
      showHeader: true,
      fontSizePt: 9,
      collapseEmptyLines: true,
    });
    expect(out.byteLength).toBeGreaterThan(1000);

    // Re-parse output: code paragraphs should now live inside tables, not top-level paragraphs
    const reparsed = await parseDocxBuffer(out, 'out.docx');
    expect(reparsed.blocks.length).toBe(0);
  });

  it('tokenizes C51 semantic symbols accurately (sbit, SFRs, headers, comments)', () => {
    const tokens = tokenizeLine('sbit LED = P1^0; // 低电平点亮', 'c51');
    const byText = Object.fromEntries(tokens.map((t) => [t.text.trim(), t.kind]));
    expect(byText['sbit']).toBe('typeKeyword');
    expect(byText['LED']).toBe('sfrMacro');
    expect(byText['P1']).toBe('sfrMacro');
    expect(byText['0']).toBe('number');
    expect(tokens.some((t) => t.kind === 'comment' && t.text.includes('低电平点亮'))).toBe(true);
  });

  it('generates Word/WPS-compatible inline-styled HTML table for clipboard paste', () => {
    const html = buildWordClipboardHtml(
      {
        code: '#include <REGX52.H>\nvoid main() {\n    P1 = 0xFE;\n}',
        language: 'c51',
        label: 'C51 · 点亮 LED',
      },
      {
        themeId: 'vscode-light',
        showLineNumbers: true,
        showHeader: true,
        fontSizePt: 9,
        collapseEmptyLines: true,
      },
    );
    expect(html).toContain('<!--StartFragment-->');
    expect(html).toContain('bgcolor="#F6F8FA"');
    expect(html).toContain('border-left:3pt solid #0969DA');
    expect(html).toContain('C51&nbsp;·&nbsp;点亮&nbsp;LED');
    expect(html).toContain('&nbsp;&nbsp;&nbsp;&nbsp;'); // preserves 4-space indent
    expect(html).toContain('#0070C1'); // P1 SFR semantic highlight
  });

  it('handles real 单片机技术实训报告.docx end-to-end preserving images and detecting all code blocks', async () => {
    const realPath = '/home/lilyco/下载/单片机技术实训报告.docx';
    if (!existsSync(realPath)) return;

    const buf = readFileSync(realPath);
    const parsed = await parseDocxBuffer(buf, '单片机技术实训报告.docx');
    expect(parsed.imageCount).toBe(10);
    expect(parsed.blocks.length).toBeGreaterThanOrEqual(11);
    expect(parsed.blocks.every((b) => b.language === 'c51' || b.language === 'c')).toBe(true);

    const out = await renderDocxWithHighlights(parsed, parsed.blocks, {
      themeId: 'github-dark',
      showLineNumbers: true,
      showHeader: true,
      fontSizePt: 9,
      collapseEmptyLines: true,
    });
    writeFileSync('/tmp/docx_codecraft_web_e2e.docx', out);
    expect(out.byteLength).toBeGreaterThan(1_900_000);
  });
});
