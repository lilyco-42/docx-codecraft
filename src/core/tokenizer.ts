import hljs from 'highlight.js/lib/core';
import c from 'highlight.js/lib/languages/c';
import cpp from 'highlight.js/lib/languages/cpp';
import python from 'highlight.js/lib/languages/python';
import java from 'highlight.js/lib/languages/java';
import rust from 'highlight.js/lib/languages/rust';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import sql from 'highlight.js/lib/languages/sql';
import verilog from 'highlight.js/lib/languages/verilog';
import bash from 'highlight.js/lib/languages/bash';
import type { SupportedLang } from './detector';
import type { TokenKind } from './themes';

hljs.registerLanguage('c', c);
hljs.registerLanguage('cpp', cpp);
hljs.registerLanguage('python', python);
hljs.registerLanguage('java', java);
hljs.registerLanguage('rust', rust);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('sql', sql);
hljs.registerLanguage('verilog', verilog);
hljs.registerLanguage('bash', bash);

export interface StyledToken {
  text: string;
  kind: TokenKind;
}

const C51_TYPE_KW = new Set([
  'sbit', 'bit', 'code', 'sfr', 'idata', 'xdata', 'pdata', 'bdata', 'data', 'interrupt', 'using',
  'void', 'unsigned', 'signed', 'char', 'int', 'short', 'long', 'float', 'double', 'typedef',
  'struct', 'enum', 'union', 'const', 'static', 'extern', 'volatile',
]);

const CONTROL_KW = new Set([
  'for', 'while', 'do', 'if', 'else', 'switch', 'case', 'default', 'break', 'continue', 'return', 'goto',
  'elif', 'try', 'except', 'finally', 'with', 'yield', 'match', 'loop', 'async', 'await',
]);

const USER_TYPES = new Set(['u8', 'u16', 'u32', 's8', 's16', 's32', 'uint8_t', 'uint16_t', 'uint32_t', 'int8_t', 'int16_t', 'int32_t', 'size_t']);

const C51_SFR_AND_MACROS = new Set([
  'P0', 'P1', 'P2', 'P3', 'IT0', 'IT1', 'EX0', 'EX1', 'EA', 'ET0', 'ET1', 'TR0', 'TR1',
  'TMOD', 'TCON', 'TH0', 'TL0', 'TH1', 'TL1', 'SCON', 'SBUF', 'IE', 'IP', 'PSW', 'ACC', 'SP',
  'ROW_PORT', 'COL_PORT', 'HOLD_TIMES', 'LCD_DATA', 'LCD_PORT', 'LCD_RS', 'LCD_RW', 'LCD_EN', 'EN_1602', 'LED',
  'FONT_DA', 'FONT_XIAO', 'NAME', 'STUID',
]);

function mapHljsClassToKind(cls: string, text: string, lang: SupportedLang): TokenKind {
  if (cls.includes('comment')) return 'comment';
  if (cls.includes('meta') && cls.includes('string')) return 'header';
  if (cls.includes('meta')) return 'preproc';
  if (cls.includes('string')) return 'string';
  if (cls.includes('number') || cls.includes('literal')) return 'number';
  if (cls.includes('title') && cls.includes('function')) return 'func';
  if (cls.includes('built_in')) return lang === 'c51' ? 'sfrMacro' : 'func';
  if (cls.includes('type')) return USER_TYPES.has(text) ? 'userType' : 'typeKeyword';
  if (cls.includes('keyword')) {
    if (CONTROL_KW.has(text)) return 'ctrlKeyword';
    return 'typeKeyword';
  }
  if (cls.includes('symbol') || cls.includes('attr') || cls.includes('variable')) return 'variable';
  return 'plain';
}

function tokenizeC51Line(line: string): StyledToken[] {
  const out: StyledToken[] = [];
  const push = (text: string, kind: TokenKind) => {
    if (!text) return;
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind) {
      prev.text += text;
    } else {
      out.push({ text, kind });
    }
  };

  // Preprocessor line fast path
  const trimmed = line.trimStart();
  if (trimmed.startsWith('#')) {
    const lead = line.slice(0, line.length - trimmed.length);
    if (lead) push(lead, 'punct');

    const cmIdx = trimmed.indexOf('//');
    const codePart = cmIdx >= 0 ? trimmed.slice(0, cmIdx) : trimmed;
    const commentPart = cmIdx >= 0 ? trimmed.slice(cmIdx) : '';

    const incMatch = codePart.match(/^(#\s*include)(\s*)(<[^>]+>|"[^"]+")(.*)$/);
    const defMatch = codePart.match(/^(#\s*define)(\s+)([A-Za-z_]\w*)(.*)$/);
    if (incMatch) {
      push(incMatch[1], 'preproc');
      push(incMatch[2], 'punct');
      push(incMatch[3], 'header');
      push(incMatch[4], 'punct');
    } else if (defMatch) {
      push(defMatch[1], 'preproc');
      push(defMatch[2], 'punct');
      push(defMatch[3], 'sfrMacro');
      if (defMatch[4]) {
        for (const t of tokenizeC51Line(defMatch[4])) push(t.text, t.kind);
      }
    } else {
      push(codePart, 'preproc');
    }
    if (commentPart) push(commentPart, 'comment');
    return out;
  }

  // Regex tokenizer for C51
  const tokenRe = /(\/\/.*$|\/\*[\s\S]*?\*\/|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|0[xX][0-9a-fA-F]+|\b\d+(?:\.\d+)?\b|[A-Za-z_]\w*|\s+|.)/g;
  const matches = Array.from(line.matchAll(tokenRe), (m) => m[0]);

  for (let i = 0; i < matches.length; i++) {
    const tok = matches[i];
    if (tok.startsWith('//') || tok.startsWith('/*')) {
      push(tok, 'comment');
    } else if (tok.startsWith('"') || tok.startsWith("'")) {
      push(tok, 'string');
    } else if (/^(?:0[xX][0-9a-fA-F]+|\d)/.test(tok)) {
      push(tok, 'number');
    } else if (/^[A-Za-z_]\w*$/.test(tok)) {
      // Peek next non-whitespace token for function call detection
      let nextNonWs = '';
      for (let j = i + 1; j < matches.length; j++) {
        if (matches[j].trim()) {
          nextNonWs = matches[j].trim();
          break;
        }
      }
      if (CONTROL_KW.has(tok)) {
        push(tok, 'ctrlKeyword');
      } else if (C51_TYPE_KW.has(tok)) {
        push(tok, 'typeKeyword');
      } else if (USER_TYPES.has(tok)) {
        push(tok, 'userType');
      } else if (C51_SFR_AND_MACROS.has(tok) || /^[A-Z][A-Z0-9_]{2,}$/.test(tok)) {
        push(tok, 'sfrMacro');
      } else if (nextNonWs === '(') {
        push(tok, 'func');
      } else {
        push(tok, 'variable');
      }
    } else {
      push(tok, 'punct');
    }
  }
  return out;
}

function parseHljsHtmlToTokens(html: string, lang: SupportedLang): StyledToken[] {
  const doc = new DOMParser().parseFromString(`<code>${html}</code>`, 'text/html');
  const root = doc.body.firstElementChild;
  const out: StyledToken[] = [];

  const push = (text: string, kind: TokenKind) => {
    if (!text) return;
    const prev = out[out.length - 1];
    if (prev && prev.kind === kind) {
      prev.text += text;
    } else {
      out.push({ text, kind });
    }
  };

  const walk = (node: Node, activeClass: string) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const txt = node.textContent ?? '';
      const kind = activeClass ? mapHljsClassToKind(activeClass, txt.trim(), lang) : 'plain';
      push(txt, kind);
      return;
    }
    if (node.nodeType === Node.ELEMENT_NODE) {
      const el = node as Element;
      const cls = el.getAttribute('class') || activeClass;
      for (const child of Array.from(el.childNodes)) {
        walk(child, cls);
      }
    }
  };

  if (root) walk(root, '');
  return out;
}

export function tokenizeLine(line: string, lang: SupportedLang): StyledToken[] {
  if (!line) return [];
  if (lang === 'c51') {
    return tokenizeC51Line(line);
  }
  const hljsLang = hljs.getLanguage(lang) ? lang : 'c';
  const result = hljs.highlight(line, { language: hljsLang, ignoreIllegals: true });
  return parseHljsHtmlToTokens(result.value, lang);
}
