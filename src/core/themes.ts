export type TokenKind =
  | 'preproc'
  | 'header'
  | 'ctrlKeyword'
  | 'typeKeyword'
  | 'userType'
  | 'func'
  | 'sfrMacro'
  | 'variable'
  | 'number'
  | 'string'
  | 'comment'
  | 'punct'
  | 'lineno'
  | 'plain';

export interface TokenStyle {
  color: string; // 6-digit hex without '#'
  bold?: boolean;
  italic?: boolean;
}

export interface CodeTheme {
  id: 'vscode-light' | 'github-dark' | 'academic-minimal';
  name: string;
  badge: string;
  headerBg: string;
  headerFg: string;
  bodyBg: string;
  borderColor: string;
  accentColor: string;
  accentSizeEighthPt: number; // e.g. 18 = 2.25pt
  tokens: Record<TokenKind, TokenStyle>;
}

export const THEMES: Record<CodeTheme['id'], CodeTheme> = {
  'vscode-light': {
    id: 'vscode-light',
    name: 'VS Code Light+',
    badge: '论文 / 打印推荐',
    headerBg: 'EAEEF2',
    headerFg: '57606A',
    bodyBg: 'F6F8FA',
    borderColor: 'D0D7DE',
    accentColor: '0969DA',
    accentSizeEighthPt: 18,
    tokens: {
      preproc:     { color: 'AF00DB' },
      header:      { color: 'A31515' },
      ctrlKeyword: { color: 'AF00DB', bold: true },
      typeKeyword: { color: '0000FF', bold: true },
      userType:    { color: '267F99', bold: true },
      func:        { color: '795E26' },
      sfrMacro:    { color: '0070C1', bold: true },
      variable:    { color: '001080' },
      number:      { color: '098658' },
      string:      { color: 'A31515' },
      comment:     { color: '008000', italic: true },
      punct:       { color: '24292F' },
      lineno:      { color: '8C959F' },
      plain:       { color: '24292F' },
    },
  },
  'github-dark': {
    id: 'github-dark',
    name: 'GitHub Dark',
    badge: '屏幕展示极客风',
    headerBg: '161B22',
    headerFg: '8B949E',
    bodyBg: '0D1117',
    borderColor: '30363D',
    accentColor: '58A6FF',
    accentSizeEighthPt: 18,
    tokens: {
      preproc:     { color: 'FF7B72' },
      header:      { color: 'A5D6FF' },
      ctrlKeyword: { color: 'FF7B72', bold: true },
      typeKeyword: { color: 'FF7B72', bold: true },
      userType:    { color: 'FFA657', bold: true },
      func:        { color: 'D2A8FF' },
      sfrMacro:    { color: '79C0FF', bold: true },
      variable:    { color: 'E6EDF3' },
      number:      { color: '79C0FF' },
      string:      { color: 'A5D6FF' },
      comment:     { color: '8B949E', italic: true },
      punct:       { color: 'C9D1D9' },
      lineno:      { color: '6E7681' },
      plain:       { color: 'E6EDF3' },
    },
  },
  'academic-minimal': {
    id: 'academic-minimal',
    name: '学术极简',
    badge: '黑白打印友好',
    headerBg: 'F3F4F6',
    headerFg: '374151',
    bodyBg: 'FFFFFF',
    borderColor: '9CA3AF',
    accentColor: '1F2937',
    accentSizeEighthPt: 12,
    tokens: {
      preproc:     { color: '4B5563', bold: true },
      header:      { color: '374151' },
      ctrlKeyword: { color: '111827', bold: true },
      typeKeyword: { color: '1F2937', bold: true },
      userType:    { color: '374151', bold: true },
      func:        { color: '111827', bold: true },
      sfrMacro:    { color: '1F2937', bold: true },
      variable:    { color: '374151' },
      number:      { color: '4B5563' },
      string:      { color: '374151', italic: true },
      comment:     { color: '6B7280', italic: true },
      punct:       { color: '374151' },
      lineno:      { color: '9CA3AF' },
      plain:       { color: '1F2937' },
    },
  },
};

export const THEME_LIST: CodeTheme[] = [
  THEMES['vscode-light'],
  THEMES['github-dark'],
  THEMES['academic-minimal'],
];
