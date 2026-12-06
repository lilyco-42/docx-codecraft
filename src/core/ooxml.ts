import JSZip from 'jszip';
import { detectCodeBlocks, type DetectedBlock, type ParagraphSnapshot } from './detector';
import { THEMES, type CodeTheme } from './themes';
import { tokenizeLine } from './tokenizer';

const NS_W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const NS_XML = 'http://www.w3.org/XML/1998/namespace';

export interface RenderOptions {
  themeId: CodeTheme['id'];
  showLineNumbers: boolean;
  showHeader: boolean;
  fontSizePt: number; // e.g. 9
  collapseEmptyLines: boolean;
}

export interface ParsedDocx {
  fileName: string;
  zip: JSZip;
  doc: Document;
  blocks: DetectedBlock[];
  totalParagraphs: number;
  imageCount: number;
}

function getParagraphText(p: Element): string {
  const texts = p.getElementsByTagNameNS(NS_W, 't');
  let acc = '';
  for (let i = 0; i < texts.length; i++) {
    acc += texts[i].textContent ?? '';
  }
  return acc;
}

function hasDrawing(p: Element): boolean {
  return (
    p.getElementsByTagNameNS(NS_A, 'blip').length > 0 ||
    p.getElementsByTagNameNS(NS_W, 'drawing').length > 0 ||
    p.getElementsByTagNameNS(NS_W, 'pict').length > 0
  );
}

export async function parseDocxBuffer(buffer: ArrayBuffer | Uint8Array, fileName: string): Promise<ParsedDocx> {
  const zip = await JSZip.loadAsync(buffer);
  const docEntry = zip.file('word/document.xml');
  if (!docEntry) {
    throw new Error('无效的 .docx 文件：缺少 word/document.xml');
  }
  const xmlText = await docEntry.async('string');
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) {
    throw new Error('word/document.xml 解析失败');
  }

  const body = doc.getElementsByTagNameNS(NS_W, 'body')[0];
  if (!body) {
    throw new Error('文档缺少 w:body 节点');
  }

  const snapshots: ParagraphSnapshot[] = [];
  let imageCount = 0;
  const children = Array.from(body.childNodes).filter((n): n is Element => n.nodeType === Node.ELEMENT_NODE);

  children.forEach((el, bodyIndex) => {
    if (el.namespaceURI === NS_W && el.localName === 'p') {
      const drawing = hasDrawing(el);
      if (drawing) imageCount++;
      snapshots.push({
        bodyIndex,
        text: getParagraphText(el),
        hasDrawing: drawing,
      });
    }
  });

  const blocks = detectCodeBlocks(snapshots);
  return {
    fileName,
    zip,
    doc,
    blocks,
    totalParagraphs: snapshots.length,
    imageCount,
  };
}

function wEl(doc: Document, local: string, attrs?: Record<string, string>): Element {
  const el = doc.createElementNS(NS_W, `w:${local}`);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      if (k === 'xml:space') {
        el.setAttributeNS(NS_XML, 'xml:space', v);
      } else {
        el.setAttributeNS(NS_W, `w:${k}`, v);
      }
    }
  }
  return el;
}

function makeRun(
  doc: Document,
  text: string,
  color: string,
  bold: boolean,
  italic: boolean,
  sizeHalfPt: string,
): Element {
  const r = wEl(doc, 'r');
  const rPr = wEl(doc, 'rPr');
  rPr.appendChild(
    wEl(doc, 'rFonts', {
      ascii: 'Consolas',
      hAnsi: 'Consolas',
      cs: 'Consolas',
      eastAsia: 'Microsoft YaHei',
    }),
  );
  if (bold) {
    rPr.appendChild(wEl(doc, 'b'));
    rPr.appendChild(wEl(doc, 'bCs'));
  }
  if (italic) {
    rPr.appendChild(wEl(doc, 'i'));
    rPr.appendChild(wEl(doc, 'iCs'));
  }
  rPr.appendChild(wEl(doc, 'color', { val: color }));
  rPr.appendChild(wEl(doc, 'sz', { val: sizeHalfPt }));
  rPr.appendChild(wEl(doc, 'szCs', { val: sizeHalfPt }));
  r.appendChild(rPr);

  const t = wEl(doc, 't', { 'xml:space': 'preserve' });
  t.textContent = text;
  r.appendChild(t);
  return r;
}

export function cleanBlockLines(rawLines: string[], collapseEmptyLines: boolean): string[] {
  const out: string[] = [];
  for (const raw of rawLines) {
    const trimmedRight = raw.replace(/\s+$/, '');
    if (!trimmedRight) {
      if (!collapseEmptyLines) {
        out.push('');
      } else if (out.length > 0 && out[out.length - 1] !== '') {
        out.push('');
      }
    } else {
      out.push(trimmedRight);
    }
  }
  while (out.length > 0 && out[0] === '') out.shift();
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

function buildCodeCardTable(doc: Document, block: DetectedBlock, opts: RenderOptions): Element {
  const theme = THEMES[opts.themeId];
  const cleaned = cleanBlockLines(block.lines, opts.collapseEmptyLines);
  const codeSizeHalfPt = String(Math.round(opts.fontSizePt * 2));
  const linenoSizeHalfPt = String(Math.max(14, Math.round(opts.fontSizePt * 2) - 1));
  const headerSizeHalfPt = String(Math.max(15, Math.round(opts.fontSizePt * 2) - 2));

  const tbl = wEl(doc, 'tbl');
  const tblPr = wEl(doc, 'tblPr');
  tblPr.appendChild(wEl(doc, 'tblW', { w: '5000', type: 'pct' }));

  // Strictly XSD-ordered w:tblBorders: top, left, bottom, right, insideH, insideV
  const tblBorders = wEl(doc, 'tblBorders');
  const borders: Array<[string, string, string, string]> = [
    ['top', 'single', '4', theme.borderColor],
    ['left', 'single', String(theme.accentSizeEighthPt), theme.accentColor],
    ['bottom', 'single', '4', theme.borderColor],
    ['right', 'single', '4', theme.borderColor],
    ['insideH', 'single', '4', theme.borderColor],
    ['insideV', 'none', '0', 'auto'],
  ];
  for (const [side, val, sz, color] of borders) {
    tblBorders.appendChild(wEl(doc, side, { val, sz, space: '0', color }));
  }
  tblPr.appendChild(tblBorders);
  tblPr.appendChild(wEl(doc, 'tblLayout', { type: 'fixed' }));
  tbl.appendChild(tblPr);

  const tblGrid = wEl(doc, 'tblGrid');
  tblGrid.appendChild(wEl(doc, 'gridCol', { w: '9000' }));
  tbl.appendChild(tblGrid);

  // Row 1: Optional header bar
  if (opts.showHeader) {
    const tr1 = wEl(doc, 'tr');
    const trPr1 = wEl(doc, 'trPr');
    trPr1.appendChild(wEl(doc, 'cantSplit'));
    trPr1.appendChild(wEl(doc, 'tblHeader'));
    tr1.appendChild(trPr1);

    const tc1 = wEl(doc, 'tc');
    const tcPr1 = wEl(doc, 'tcPr');
    tcPr1.appendChild(wEl(doc, 'tcW', { w: '5000', type: 'pct' }));
    tcPr1.appendChild(wEl(doc, 'shd', { val: 'clear', color: 'auto', fill: theme.headerBg }));
    // Strictly XSD-ordered w:tcMar: top, left, bottom, right
    const tcMar1 = wEl(doc, 'tcMar');
    tcMar1.appendChild(wEl(doc, 'top', { w: '50', type: 'dxa' }));
    tcMar1.appendChild(wEl(doc, 'left', { w: '140', type: 'dxa' }));
    tcMar1.appendChild(wEl(doc, 'bottom', { w: '50', type: 'dxa' }));
    tcMar1.appendChild(wEl(doc, 'right', { w: '140', type: 'dxa' }));
    tcPr1.appendChild(tcMar1);
    tc1.appendChild(tcPr1);

    const p1 = wEl(doc, 'p');
    const pPr1 = wEl(doc, 'pPr');
    pPr1.appendChild(wEl(doc, 'spacing', { before: '0', after: '0', line: '240', lineRule: 'auto' }));
    p1.appendChild(pPr1);
    p1.appendChild(makeRun(doc, block.label, theme.headerFg, true, false, headerSizeHalfPt));
    tc1.appendChild(p1);
    tr1.appendChild(tc1);
    tbl.appendChild(tr1);
  }

  // Row 2: Highlighted code body
  const tr2 = wEl(doc, 'tr');
  const tc2 = wEl(doc, 'tc');
  const tcPr2 = wEl(doc, 'tcPr');
  tcPr2.appendChild(wEl(doc, 'tcW', { w: '5000', type: 'pct' }));
  tcPr2.appendChild(wEl(doc, 'shd', { val: 'clear', color: 'auto', fill: theme.bodyBg }));
  const tcMar2 = wEl(doc, 'tcMar');
  tcMar2.appendChild(wEl(doc, 'top', { w: '80', type: 'dxa' }));
  tcMar2.appendChild(wEl(doc, 'left', { w: '140', type: 'dxa' }));
  tcMar2.appendChild(wEl(doc, 'bottom', { w: '80', type: 'dxa' }));
  tcMar2.appendChild(wEl(doc, 'right', { w: '120', type: 'dxa' }));
  tcPr2.appendChild(tcMar2);
  tc2.appendChild(tcPr2);

  const width = String(Math.max(1, cleaned.length)).length;
  const linenoStyle = theme.tokens.lineno;

  cleaned.forEach((line, idx) => {
    const p = wEl(doc, 'p');
    const pPr = wEl(doc, 'pPr');
    pPr.appendChild(wEl(doc, 'spacing', { before: '0', after: '0', line: '264', lineRule: 'auto' }));
    p.appendChild(pPr);

    if (opts.showLineNumbers) {
      const gutter = `${String(idx + 1).padStart(width, ' ')} │ `;
      p.appendChild(makeRun(doc, gutter, linenoStyle.color, false, false, linenoSizeHalfPt));
    }

    if (line) {
      const tokens = tokenizeLine(line, block.language);
      for (const tok of tokens) {
        const st = theme.tokens[tok.kind];
        p.appendChild(makeRun(doc, tok.text, st.color, Boolean(st.bold), Boolean(st.italic), codeSizeHalfPt));
      }
    }
    tc2.appendChild(p);
  });

  tr2.appendChild(tc2);
  tbl.appendChild(tr2);
  return tbl;
}

export async function renderDocxWithHighlights(
  parsed: ParsedDocx,
  blocks: DetectedBlock[],
  opts: RenderOptions,
): Promise<Uint8Array> {
  // Clone XML document so repeated exports with different themes never mutate the parsed source
  const serializer = new XMLSerializer();
  const parser = new DOMParser();
  const clonedDoc = parser.parseFromString(serializer.serializeToString(parsed.doc), 'application/xml');
  const body = clonedDoc.getElementsByTagNameNS(NS_W, 'body')[0];

  const bodyElements = Array.from(body.childNodes).filter((n): n is Element => n.nodeType === Node.ELEMENT_NODE);
  const activeBlocks = blocks
    .filter((b) => b.enabled)
    .sort((a, b) => b.startIndex - a.startIndex); // reverse order so indices stay stable

  for (const block of activeBlocks) {
    const firstEl = bodyElements[block.startIndex];
    if (!firstEl || !firstEl.parentNode) continue;

    const card = buildCodeCardTable(clonedDoc, block, opts);
    const spacer = wEl(clonedDoc, 'p');
    const spPr = wEl(clonedDoc, 'pPr');
    spPr.appendChild(wEl(clonedDoc, 'spacing', { before: '0', after: '60', line: '120', lineRule: 'exact' }));
    spacer.appendChild(spPr);

    body.insertBefore(card, firstEl);
    body.insertBefore(spacer, firstEl);

    for (let idx = block.startIndex; idx <= block.endIndex; idx++) {
      const target = bodyElements[idx];
      if (target && target.parentNode === body) {
        body.removeChild(target);
      }
    }
  }

  let newXml = serializer.serializeToString(clonedDoc);
  if (!newXml.startsWith('<?xml')) {
    newXml = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n${newXml}`;
  }

  // Clone zip entries into a fresh zip archive
  const outZip = new JSZip();
  const entries = Object.values(parsed.zip.files);
  for (const entry of entries) {
    if (entry.dir) continue;
    if (entry.name === 'word/document.xml') {
      outZip.file(entry.name, newXml);
    } else {
      const content = await entry.async('uint8array');
      outZip.file(entry.name, content);
    }
  }

  return outZip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}
