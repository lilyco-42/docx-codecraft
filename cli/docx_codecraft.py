#!/usr/bin/env python3
"""
DocxCodeCraft CLI — Batch auto-detect & LSP-style IDE card syntax highlighter for .docx files.

Usage:
  ./docx_codecraft.py report.docx
  ./docx_codecraft.py report.docx -o out.docx --theme github-dark --no-lineno
  ./docx_codecraft.py ./reports_folder/ --theme vscode-light
"""
from __future__ import annotations

import argparse
import re
import shutil
import sys
import zipfile
from pathlib import Path
from lxml import etree as LET
from pygments.lexers import get_lexer_by_name
from pygments.token import Token

NS_W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"
NS_A = "http://schemas.openxmlformats.org/drawingml/2006/main"
NS_XML = "http://www.w3.org/XML/1998/namespace"
W = f"{{{NS_W}}}"

THEMES = {
    "vscode-light": {
        "headerBg": "EAEEF2", "headerFg": "57606A", "bodyBg": "F6F8FA",
        "borderColor": "D0D7DE", "accentColor": "0969DA", "accentSz": "18",
        "tokens": {
            "preproc": ("AF00DB", False, False),
            "header": ("A31515", False, False),
            "ctrlKeyword": ("AF00DB", True, False),
            "typeKeyword": ("0000FF", True, False),
            "userType": ("267F99", True, False),
            "func": ("795E26", False, False),
            "sfrMacro": ("0070C1", True, False),
            "variable": ("001080", False, False),
            "number": ("098658", False, False),
            "string": ("A31515", False, False),
            "comment": ("008000", False, True),
            "punct": ("24292F", False, False),
            "lineno": ("8C959F", False, False),
            "plain": ("24292F", False, False),
        },
    },
    "github-dark": {
        "headerBg": "161B22", "headerFg": "8B949E", "bodyBg": "0D1117",
        "borderColor": "30363D", "accentColor": "58A6FF", "accentSz": "18",
        "tokens": {
            "preproc": ("FF7B72", False, False),
            "header": ("A5D6FF", False, False),
            "ctrlKeyword": ("FF7B72", True, False),
            "typeKeyword": ("FF7B72", True, False),
            "userType": ("FFA657", True, False),
            "func": ("D2A8FF", False, False),
            "sfrMacro": ("79C0FF", True, False),
            "variable": ("E6EDF3", False, False),
            "number": ("79C0FF", False, False),
            "string": ("A5D6FF", False, False),
            "comment": ("8B949E", False, True),
            "punct": ("C9D1D9", False, False),
            "lineno": ("6E7681", False, False),
            "plain": ("E6EDF3", False, False),
        },
    },
    "academic-minimal": {
        "headerBg": "F3F4F6", "headerFg": "374151", "bodyBg": "FFFFFF",
        "borderColor": "9CA3AF", "accentColor": "1F2937", "accentSz": "12",
        "tokens": {
            "preproc": ("4B5563", True, False),
            "header": ("374151", False, False),
            "ctrlKeyword": ("111827", True, False),
            "typeKeyword": ("1F2937", True, False),
            "userType": ("374151", True, False),
            "func": ("111827", True, False),
            "sfrMacro": ("1F2937", True, False),
            "variable": ("374151", False, False),
            "number": ("4B5563", False, False),
            "string": ("374151", False, True),
            "comment": ("6B7280", False, True),
            "punct": ("374151", False, False),
            "lineno": ("9CA3AF", False, False),
            "plain": ("1F2937", False, False),
        },
    },
}

LANG_LABELS = {
    "c51": "C51", "c": "C", "cpp": "C++", "python": "Python", "java": "Java",
    "rust": "Rust", "javascript": "JavaScript", "typescript": "TypeScript",
    "sql": "SQL", "verilog": "Verilog", "bash": "Shell",
}

HEADING_PROSE_RE = re.compile(
    r"^(?:[一二三四五六七八九十]+、|（[一二三四五六七八九十]+）|\([一二三四五六七八九十]+\)|\d+\.\s*[\u4e00-\u9fa5]|说明[：:]|注[：:]|表\s*\d|图\s*\d|实验现象|拓展实验现象|流程图|仿真原理图|院\s*系|实训|指导教师|姓\s*名|学\s*号|《)"
)

STRONG_CODE_PATTERNS = [
    re.compile(r"^\s*#\s*(include|define|ifdef|ifndef|endif|pragma)\b"),
    re.compile(r"^\s*(?://|/\*|\*/|\*\s)"),
    re.compile(r"^\s*(?:void|int|unsigned|signed|char|short|long|float|double|sbit|bit|sfr|typedef|struct|enum|static|const|extern|u8|u16|u32|uint8_t|uint16_t)\b"),
    re.compile(r"^\s*(?:for|while|if|else|switch|case|default|return|break|continue)\b"),
    re.compile(r"^\s*(?:def|class|import|from\s+\w+\s+import|async\s+def|elif|except|finally|with|yield)\b"),
    re.compile(r"^\s*(?:fn|pub\s+fn|pub\s+struct|impl|use\s+\w|let\s+mut|let\s+\w+\s*[:=]|match\s+)"),
    re.compile(r"^\s*(?:public|private|protected|package|interface|function|const|let|var|export|SELECT|INSERT|UPDATE|DELETE|CREATE\s+TABLE|module\s+\w|endmodule|always\s*@)\b"),
    re.compile(r"^\s*[{}]\s*;?\s*(?://.*)?$"),
    re.compile(r"[;{}]\s*(?://.*)?$"),
    re.compile(r"\b0x[0-9A-Fa-f]+\b"),
    re.compile(r"^\s*[A-Za-z_]\w*\s*(?:\[[^\]]*\])?\s*(?:=|\+=|-=|\|=|&=|\^=|<<=|>>=|\+\+|--)\s*"),
    re.compile(r"^\s*[A-Za-z_]\w*\s*\([^)]*\)\s*;?\s*(?://.*)?$"),
]

C51_TYPE_KW = {"sbit", "bit", "code", "sfr", "idata", "xdata", "pdata", "bdata", "data", "interrupt", "using"}
CONTROL_KW = {"for", "while", "do", "if", "else", "switch", "case", "default", "break", "continue", "return", "goto", "elif", "try", "except", "finally", "with", "yield", "match", "loop"}
TYPE_KW = {"void", "unsigned", "signed", "char", "int", "short", "long", "float", "double", "typedef", "struct", "enum", "union", "const", "static", "extern", "volatile"}
USER_TYPES = {"u8", "u16", "u32", "uint8_t", "uint16_t", "uint32_t", "size_t"}
C51_SFR = {"P0", "P1", "P2", "P3", "IT0", "IT1", "EX0", "EX1", "EA", "ET0", "ET1", "TR0", "TR1", "TMOD", "TCON", "TH0", "TL0", "TH1", "TL1", "ROW_PORT", "COL_PORT", "HOLD_TIMES", "LCD_DATA", "LCD_PORT", "LCD_RS", "LCD_RW", "LCD_EN", "EN_1602", "LED", "FONT_DA", "FONT_XIAO", "NAME", "STUID"}


def is_code_line(raw: str) -> bool:
    trimmed = raw.strip()
    if not trimmed:
        return False
    if trimmed.startswith(("//", "/*", "*/")):
        return True
    if HEADING_PROSE_RE.match(trimmed):
        return False
    no_comment = re.sub(r'"[^"]*"|\'[^\']*\'', "", trimmed.split("//", 1)[0])
    cjk = len(re.findall(r"[\u4e00-\u9fff]", no_comment))
    ascii_code = len(re.findall(r"[A-Za-z0-9_{}();=<>[\]+\-*/&|^!~#]", no_comment))
    if cjk >= 4 and cjk > ascii_code:
        return False
    if re.search(r"[。！？]$", no_comment) and cjk >= 3:
        return False
    return any(p.search(trimmed) for p in STRONG_CODE_PATTERNS)


def detect_language(lines: list[str]) -> str:
    joined = "\n".join(lines)
    if re.search(r"REGX?5[12]\.H", joined, re.I) or re.search(r"\b(sbit|sfr|interrupt\s+\d|u8\s+code|_crol_|_cror_|TMOD|TH0|TL0)\b", joined):
        return "c51"
    if re.search(r"#\s*include\s*<(iostream|vector|string|algorithm)", joined) or re.search(r"\b(std::|cout|cin|nullptr)\b", joined):
        return "cpp"
    if re.search(r"#\s*include\s*<", joined) or re.search(r"\b(printf|scanf|void\s+main|int\s+main)\b", joined):
        return "c"
    if re.search(r"\b(fn\s+\w+|let\s+mut\b|println!|impl\s+\w)", joined):
        return "rust"
    if re.search(r"^\s*(def\s+\w+|from\s+\w+\s+import|import\s+\w+)", joined, re.M):
        return "python"
    if re.search(r"\b(public\s+class|System\.out\.println)\b", joined):
        return "java"
    if re.search(r"\b(SELECT\s+.+\s+FROM|CREATE\s+TABLE)\b", joined, re.I):
        return "sql"
    if re.search(r"\b(module\s+\w+|endmodule|always\s*@)\b", joined):
        return "verilog"
    return "c"


def classify_pygments_token(ttype, val: str, next_non_ws: str, lang: str) -> str:
    if ttype in Token.Comment or ttype == Token.Comment:
        return "comment"
    if ttype in Token.Comment.PreprocFile:
        return "header"
    if ttype in Token.Comment.Preproc:
        return "header" if (val.startswith("<") and val.endswith(">")) else "preproc"
    if ttype in Token.Literal.String or ttype == Token.Literal.String:
        return "string"
    if ttype in Token.Literal.Number or ttype == Token.Literal.Number:
        return "number"
    if ttype in Token.Keyword or ttype == Token.Keyword:
        return "ctrlKeyword" if val in CONTROL_KW else "typeKeyword"
    if ttype in Token.Name or ttype == Token.Name:
        if val in C51_TYPE_KW or val in TYPE_KW:
            return "typeKeyword"
        if val in CONTROL_KW:
            return "ctrlKeyword"
        if val in USER_TYPES:
            return "userType"
        if lang == "c51" and (val in C51_SFR or re.match(r"^[A-Z][A-Z0-9_]{2,}$", val)):
            return "sfrMacro"
        if next_non_ws == "(":
            return "func"
        return "variable"
    return "punct"


def tokenize_line(line: str, lang: str) -> list[tuple[str, str]]:
    if not line:
        return []
    stripped = line.lstrip()
    if lang in ("c51", "c", "cpp") and stripped.startswith("#"):
        lead = line[: len(line) - len(stripped)]
        out: list[tuple[str, str]] = []
        if lead:
            out.append((lead, "punct"))
        cm = re.search(r"(//.*)", stripped)
        code_part = stripped[: cm.start()] if cm else stripped
        comment_part = stripped[cm.start() :] if cm else ""
        m_inc = re.match(r"(#\s*include)(\s*)(<[^>]+>|\"[^\"]+\")(.*)", code_part)
        m_def = re.match(r"(#\s*define)(\s+)([A-Za-z_]\w*)(.*)", code_part)
        if m_inc:
            out.extend([(m_inc.group(1), "preproc"), (m_inc.group(2), "punct"), (m_inc.group(3), "header"), (m_inc.group(4), "punct")])
        elif m_def:
            out.extend([(m_def.group(1), "preproc"), (m_def.group(2), "punct"), (m_def.group(3), "sfrMacro")])
            if m_def.group(4):
                out.extend(tokenize_line(m_def.group(4), lang))
        else:
            out.append((code_part, "preproc"))
        if comment_part:
            out.append((comment_part, "comment"))
        return [(t, k) for t, k in out if t]

    lexer = get_lexer_by_name("c" if lang == "c51" else lang)
    raw = list(lexer.get_tokens(line))
    if raw and raw[-1][1] == "\n":
        raw.pop()
    elif raw and raw[-1][1].endswith("\n"):
        raw[-1] = (raw[-1][0], raw[-1][1][:-1])

    out = []
    for i, (ttype, val) in enumerate(raw):
        if not val:
            continue
        nxt = ""
        for j in range(i + 1, len(raw)):
            if raw[j][1].strip():
                nxt = raw[j][1].strip()
                break
        kind = classify_pygments_token(ttype, val, nxt, lang)
        if out and out[-1][1] == kind:
            out[-1] = (out[-1][0] + val, kind)
        else:
            out.append((val, kind))
    return out


def make_run(text: str, color: str, bold: bool, italic: bool, size_half_pt: str):
    r = LET.Element(W + "r")
    rPr = LET.SubElement(r, W + "rPr")
    rFonts = LET.SubElement(rPr, W + "rFonts")
    rFonts.set(W + "ascii", "Consolas")
    rFonts.set(W + "hAnsi", "Consolas")
    rFonts.set(W + "cs", "Consolas")
    rFonts.set(W + "eastAsia", "Microsoft YaHei")
    if bold:
        LET.SubElement(rPr, W + "b")
        LET.SubElement(rPr, W + "bCs")
    if italic:
        LET.SubElement(rPr, W + "i")
        LET.SubElement(rPr, W + "iCs")
    LET.SubElement(rPr, W + "color").set(W + "val", color)
    LET.SubElement(rPr, W + "sz").set(W + "val", size_half_pt)
    LET.SubElement(rPr, W + "szCs").set(W + "val", size_half_pt)
    t = LET.SubElement(r, W + "t")
    t.set(f"{{{NS_XML}}}space", "preserve")
    t.text = text
    return r


def build_code_card(label: str, lines: list[str], lang: str, theme_id: str, show_lineno: bool, show_header: bool, font_size_pt: float):
    theme = THEMES[theme_id]
    cleaned: list[str] = []
    for ln in lines:
        r = ln.rstrip()
        if not r:
            if cleaned and cleaned[-1] != "":
                cleaned.append("")
        else:
            cleaned.append(r)
    while cleaned and cleaned[-1] == "":
        cleaned.pop()

    sz_code = str(int(round(font_size_pt * 2)))
    sz_ln = str(max(14, int(round(font_size_pt * 2)) - 1))
    sz_hdr = str(max(15, int(round(font_size_pt * 2)) - 2))

    tbl = LET.Element(W + "tbl")
    tblPr = LET.SubElement(tbl, W + "tblPr")
    tblW = LET.SubElement(tblPr, W + "tblW")
    tblW.set(W + "w", "5000")
    tblW.set(W + "type", "pct")

    # Strictly XSD-ordered w:tblBorders: top, left, bottom, right, insideH, insideV
    tblBorders = LET.SubElement(tblPr, W + "tblBorders")
    for side, val, sz, col in [
        ("top", "single", "4", theme["borderColor"]),
        ("left", "single", theme["accentSz"], theme["accentColor"]),
        ("bottom", "single", "4", theme["borderColor"]),
        ("right", "single", "4", theme["borderColor"]),
        ("insideH", "single", "4", theme["borderColor"]),
        ("insideV", "none", "0", "auto"),
    ]:
        b = LET.SubElement(tblBorders, W + side)
        b.set(W + "val", val)
        b.set(W + "sz", sz)
        b.set(W + "space", "0")
        b.set(W + "color", col)

    LET.SubElement(tblPr, W + "tblLayout").set(W + "type", "fixed")
    tblGrid = LET.SubElement(tbl, W + "tblGrid")
    LET.SubElement(tblGrid, W + "gridCol").set(W + "w", "9000")

    if show_header:
        tr1 = LET.SubElement(tbl, W + "tr")
        trPr1 = LET.SubElement(tr1, W + "trPr")
        LET.SubElement(trPr1, W + "cantSplit")
        LET.SubElement(trPr1, W + "tblHeader")
        tc1 = LET.SubElement(tr1, W + "tc")
        tcPr1 = LET.SubElement(tc1, W + "tcPr")
        tcW1 = LET.SubElement(tcPr1, W + "tcW")
        tcW1.set(W + "w", "5000")
        tcW1.set(W + "type", "pct")
        shd1 = LET.SubElement(tcPr1, W + "shd")
        shd1.set(W + "val", "clear")
        shd1.set(W + "color", "auto")
        shd1.set(W + "fill", theme["headerBg"])
        # Strictly XSD-ordered w:tcMar: top, left, bottom, right
        tcMar1 = LET.SubElement(tcPr1, W + "tcMar")
        for side, wv in [("top", "50"), ("left", "140"), ("bottom", "50"), ("right", "140")]:
            m = LET.SubElement(tcMar1, W + side)
            m.set(W + "w", wv)
            m.set(W + "type", "dxa")
        p1 = LET.SubElement(tc1, W + "p")
        sp1 = LET.SubElement(LET.SubElement(p1, W + "pPr"), W + "spacing")
        sp1.set(W + "before", "0")
        sp1.set(W + "after", "0")
        sp1.set(W + "line", "240")
        sp1.set(W + "lineRule", "auto")
        p1.append(make_run(label, theme["headerFg"], True, False, sz_hdr))

    tr2 = LET.SubElement(tbl, W + "tr")
    tc2 = LET.SubElement(tr2, W + "tc")
    tcPr2 = LET.SubElement(tc2, W + "tcPr")
    tcW2 = LET.SubElement(tcPr2, W + "tcW")
    tcW2.set(W + "w", "5000")
    tcW2.set(W + "type", "pct")
    shd2 = LET.SubElement(tcPr2, W + "shd")
    shd2.set(W + "val", "clear")
    shd2.set(W + "color", "auto")
    shd2.set(W + "fill", theme["bodyBg"])
    tcMar2 = LET.SubElement(tcPr2, W + "tcMar")
    for side, wv in [("top", "80"), ("left", "140"), ("bottom", "80"), ("right", "120")]:
        m = LET.SubElement(tcMar2, W + side)
        m.set(W + "w", wv)
        m.set(W + "type", "dxa")

    width = len(str(max(1, len(cleaned))))
    ln_col, ln_b, ln_i = theme["tokens"]["lineno"]
    for idx, line in enumerate(cleaned, 1):
        p = LET.SubElement(tc2, W + "p")
        sp = LET.SubElement(LET.SubElement(p, W + "pPr"), W + "spacing")
        sp.set(W + "before", "0")
        sp.set(W + "after", "0")
        sp.set(W + "line", "264")
        sp.set(W + "lineRule", "auto")
        if show_lineno:
            p.append(make_run(f"{idx:>{width}} │ ", ln_col, ln_b, ln_i, sz_ln))
        for tok_txt, kind in tokenize_line(line, lang):
            col, bld, itl = theme["tokens"][kind]
            p.append(make_run(tok_txt, col, bld, itl, sz_code))

    return tbl


def process_docx(src: Path, dst: Path, theme: str, show_lineno: bool, show_header: bool, font_size: float) -> int:
    with zipfile.ZipFile(src, "r") as zin:
        root = LET.fromstring(zin.read("word/document.xml"), LET.XMLParser(remove_blank_text=False))
        body = root.find(W + "body")
        children = list(body)

        snaps = []
        for idx, el in enumerate(children):
            if el.tag == W + "p":
                has_img = (el.find(f".//{{{NS_A}}}blip") is not None) or (el.find(f".//{W}drawing") is not None)
                txt = "".join(t.text for t in el.iter(W + "t") if t.text)
                snaps.append((idx, txt, has_img))

        flags = [(not has_img) and is_code_line(txt) for _, txt, has_img in snaps]
        blocks = []
        i = 0
        while i < len(snaps):
            if not flags[i]:
                i += 1
                continue
            start_s = i
            end_s = i
            j = i + 1
            while j < len(snaps):
                if snaps[j][2]:
                    break
                if flags[j]:
                    end_s = j
                    j += 1
                    continue
                if snaps[j][1].strip() == "":
                    look = j
                    while look < len(snaps) and snaps[look][1].strip() == "" and not snaps[look][2]:
                        look += 1
                    if look < len(snaps) and flags[look] and look - j <= 2:
                        j = look
                        continue
                break

            sl = snaps[start_s : end_s + 1]
            if sum(1 for _, t, _ in sl if t.strip()) >= 2:
                lines = [t for _, t, _ in sl]
                lang = detect_language(lines)
                prefix = LANG_LABELS[lang]
                label = f"{prefix} · 代码块 {len(blocks) + 1}"
                for k in range(start_s - 1, max(-1, start_s - 4), -1):
                    cand = snaps[k][1].strip()
                    if not cand:
                        continue
                    if len(cand) <= 36 and not re.search(r"[。！？]$", cand):
                        cleaned_lbl = re.sub(r"^\d+\.\s*|^（[一二三四五六七八九十]+）\s*|[：:]$", "", cand).strip()
                        if cleaned_lbl:
                            label = f"{prefix} · {cleaned_lbl}"
                    break
                blocks.append((sl[0][0], sl[-1][0], lines, lang, label))
            i = end_s + 1

        for start_idx, end_idx, lines, lang, label in reversed(blocks):
            card = build_code_card(label, lines, lang, theme, show_lineno, show_header, font_size)
            anchor = children[start_idx]
            pos = body.index(anchor)
            body.insert(pos, card)
            spacer = LET.Element(W + "p")
            sp = LET.SubElement(LET.SubElement(spacer, W + "pPr"), W + "spacing")
            sp.set(W + "before", "0")
            sp.set(W + "after", "60")
            sp.set(W + "line", "120")
            sp.set(W + "lineRule", "exact")
            body.insert(pos + 1, spacer)
            for idx in range(start_idx, end_idx + 1):
                body.remove(children[idx])

        new_xml = LET.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
        tmp = dst.with_suffix(".docx.tmp")
        with zipfile.ZipFile(tmp, "w", zipfile.ZIP_DEFLATED) as zout:
            for item in zin.infolist():
                zout.writestr(item, new_xml if item.filename == "word/document.xml" else zin.read(item.filename))
        shutil.move(tmp, dst)
        return len(blocks)


def main() -> int:
    ap = argparse.ArgumentParser(description="DocxCodeCraft CLI: batch IDE code-card highlighter for .docx")
    ap.add_argument("input", help="Input .docx file or directory")
    ap.add_argument("-o", "--output", help="Output .docx path (single file mode)")
    ap.add_argument("--theme", choices=list(THEMES.keys()), default="vscode-light")
    ap.add_argument("--no-lineno", action="store_true", help="Hide line numbers")
    ap.add_argument("--no-header", action="store_true", help="Hide card header bar")
    ap.add_argument("--font-size", type=float, default=9.0, help="Code font size in pt (default: 9.0)")
    args = ap.parse_args()

    inp = Path(args.input)
    if not inp.exists():
        print(f"Error: path not found: {inp}", file=sys.stderr)
        return 1

    files = [inp] if inp.is_file() else sorted(p for p in inp.glob("*.docx") if not p.name.endswith("_代码高亮.docx"))
    if not files:
        print("No .docx files found.", file=sys.stderr)
        return 1

    for f in files:
        dst = Path(args.output) if (args.output and len(files) == 1) else f.with_name(f"{f.stem}_代码高亮.docx")
        count = process_docx(f, dst, args.theme, not args.no_lineno, not args.no_header, args.font_size)
        print(f"[OK] {f.name} -> {dst.name} ({count} code blocks rendered, theme={args.theme})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
