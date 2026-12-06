export type SupportedLang =
  | 'c51'
  | 'c'
  | 'cpp'
  | 'python'
  | 'java'
  | 'rust'
  | 'javascript'
  | 'typescript'
  | 'sql'
  | 'verilog'
  | 'bash';

export const LANG_LABELS: Record<SupportedLang, string> = {
  c51: 'C51',
  c: 'C',
  cpp: 'C++',
  python: 'Python',
  java: 'Java',
  rust: 'Rust',
  javascript: 'JavaScript',
  typescript: 'TypeScript',
  sql: 'SQL',
  verilog: 'Verilog',
  bash: 'Shell',
};

export interface ParagraphSnapshot {
  bodyIndex: number;
  text: string;
  hasDrawing: boolean;
}

export interface DetectedBlock {
  id: string;
  startIndex: number;
  endIndex: number;
  lines: string[];
  language: SupportedLang;
  label: string;
  enabled: boolean;
}

const HEADING_OR_PROSE_PREFIX =
  /^(?:[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|\d+\.\s*[\u4e00-\u9fa5]|说明[：:]|注[：:]|表\s*\d|图\s*\d|实验现象|拓展实验现象|流程图|仿真原理图|院\s*系|实训|指导教师|姓\s*名|学\s*号|《)/;

const STRONG_CODE_LINE = [
  /^\s*#\s*(include|define|ifdef|ifndef|endif|pragma)\b/,
  /^\s*(?:\/\/|\/\*|\*\/|\*\s)/,
  /^\s*(?:void|int|unsigned|signed|char|short|long|float|double|sbit|bit|sfr|typedef|struct|enum|static|const|extern|u8|u16|u32|uint8_t|uint16_t)\b/,
  /^\s*(?:for|while|if|else|switch|case|default|return|break|continue)\b/,
  /^\s*(?:def|class|import|from\s+\w+\s+import|async\s+def|elif|except|finally|with|yield)\b/,
  /^\s*(?:fn|pub\s+fn|pub\s+struct|impl|use\s+\w|let\s+mut|let\s+\w+\s*[:=]|match\s+)/,
  /^\s*(?:public|private|protected|package|interface|function|const|let|var|export|SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|module\s+\w|endmodule|always\s*@)\b/,
  /^\s*[{}]\s*;?\s*(?:\/\/.*)?$/,
  /[;{}]\s*(?:\/\/.*)?$/,
  /\b0x[0-9A-Fa-f]+\b/,
  /^\s*[A-Za-z_]\w*\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\|=|&=|\^=|<<=|>>=|\+\+|--)\s*/,
  /^\s*[A-Za-z_]\w*\s*\([^)]*\)\s*;?\s*(?:\/\/.*)?$/,
];

function stripLineComment(line: string): string {
  const idx = line.indexOf('//');
  return idx >= 0 ? line.slice(0, idx) : line;
}

function isLikelyCodeLine(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;

  // Comment lines are code lines
  if (/^(?:\/\/|\/\*|\*\/)/.test(trimmed)) return true;

  // Explicit Chinese headings / captions / notes are prose
  if (HEADING_OR_PROSE_PREFIX.test(trimmed)) return false;

  // Check Chinese prose density outside comments and string literals
  const noComment = stripLineComment(trimmed).replace(/"[^"]*"|'[^']*'/g, '');
  const cjkChars = (noComment.match(/[\u4e00-\u9fff]/g) || []).length;
  const asciiCodeChars = (noComment.match(/[A-Za-z0-9_{}();=<>[\]+\-*/&|^!~#]/g) || []).length;

  // If mostly Chinese prose without strong code syntax, reject
  if (cjkChars >= 4 && cjkChars > asciiCodeChars) return false;
  if (/[。！？]$/.test(noComment) && cjkChars >= 3) return false;

  // Strong code pattern match
  for (const re of STRONG_CODE_LINE) {
    if (re.test(trimmed)) return true;
  }

  return false;
}

export function detectLanguage(lines: string[]): SupportedLang {
  const joined = lines.join('\n');
  if (
    /REGX?5[12]\.H/i.test(joined) ||
    /\b(sbit|sfr|interrupt\s+\d|u8\s+code|unsigned\s+char\s+code|_crol_|_cror_)\b/.test(joined) ||
    /\b(P[0-3]\s*\^\s*\d|TMOD|TH0|TL0|ET0|TR0|IT0|EX0)\b/.test(joined)
  ) {
    return 'c51';
  }
  if (/#\s*include\s*<(iostream|vector|string|algorithm|bits\/stdc\+\+)/.test(joined) || /\b(std::|cout|cin|nullptr|namespace)\b/.test(joined)) {
    return 'cpp';
  }
  if (/#\s*include\s*</.test(joined) || /\b(printf|scanf|malloc|void\s+main|int\s+main)\b/.test(joined)) {
    return 'c';
  }
  if (/\b(fn\s+\w+|let\s+mut\b|println!|impl\s+\w|::new\()/.test(joined)) {
    return 'rust';
  }
  if (/^\s*(def\s+\w+|from\s+\w+\s+import|import\s+\w+|if\s+__name__\s*==)/m.test(joined)) {
    return 'python';
  }
  if (/\b(public\s+class|public\s+static\s+void\s+main|System\.out\.println)\b/.test(joined)) {
    return 'java';
  }
  if (/\b(interface\s+\w+|:\s*(string|number|boolean)\b|export\s+type\b)/.test(joined)) {
    return 'typescript';
  }
  if (/\b(const\s+\w+\s*=|function\s+\w+|console\.log|=>)/.test(joined)) {
    return 'javascript';
  }
  if (/\b(SELECT\s+.+\s+FROM|CREATE\s+TABLE|INSERT\s+INTO)\b/i.test(joined)) {
    return 'sql';
  }
  if (/\b(module\s+\w+|endmodule|always\s*@|posedge|negedge)\b/.test(joined)) {
    return 'verilog';
  }
  if (/^#!\/bin\/(ba)?sh|\b(echo|grep|awk|sed|chmod|export\s+\w+=)\b/.test(joined)) {
    return 'bash';
  }
  return 'c';
}

function inferLabel(paragraphs: ParagraphSnapshot[], startSnapIdx: number, lang: SupportedLang, blockNum: number): string {
  const prefix = LANG_LABELS[lang];
  // Look back up to 3 paragraphs for a short section/item title
  for (let k = startSnapIdx - 1; k >= Math.max(0, startSnapIdx - 3); k--) {
    const t = paragraphs[k].text.trim();
    if (!t) continue;
    if (t.length <= 36 && !/[。！？]$/.test(t)) {
      const cleaned = t.replace(/^\d+\.\s*/, '').replace(/^（[一二三四五六七八九十]+）\s*/, '').replace(/[：:]$/, '').trim();
      if (cleaned) return `${prefix} · ${cleaned}`;
    }
    break;
  }
  return `${prefix} · 代码块 ${blockNum}`;
}

export function detectCodeBlocks(paragraphs: ParagraphSnapshot[]): DetectedBlock[] {
  const flags = paragraphs.map((p) => !p.hasDrawing && isLikelyCodeLine(p.text));
  const blocks: DetectedBlock[] = [];
  let i = 0;

  while (i < paragraphs.length) {
    if (!flags[i]) {
      i++;
      continue;
    }

    const startSnap = i;
    let endSnap = i;
    let j = i + 1;

    while (j < paragraphs.length) {
      if (paragraphs[j].hasDrawing) break;

      if (flags[j]) {
        endSnap = j;
        j++;
        continue;
      }

      // Allow bridging up to 2 consecutive blank lines inside a code block
      if (paragraphs[j].text.trim() === '') {
        let look = j;
        while (look < paragraphs.length && paragraphs[look].text.trim() === '' && !paragraphs[look].hasDrawing) {
          look++;
        }
        if (look < paragraphs.length && flags[look] && look - j <= 2) {
          j = look;
          continue;
        }
      }
      break;
    }

    // Collect non-empty line count; require at least 2 code lines (or 1 line with #include/main)
    const slice = paragraphs.slice(startSnap, endSnap + 1);
    const nonEmptyCount = slice.filter((p) => p.text.trim().length > 0).length;
    if (nonEmptyCount >= 2) {
      const lines = slice.map((p) => p.text);
      const language = detectLanguage(lines);
      const label = inferLabel(paragraphs, startSnap, language, blocks.length + 1);
      blocks.push({
        id: `block-${blocks.length + 1}`,
        startIndex: paragraphs[startSnap].bodyIndex,
        endIndex: paragraphs[endSnap].bodyIndex,
        lines,
        language,
        label,
        enabled: true,
      });
    }

    i = endSnap + 1;
  }

  return blocks;
}
