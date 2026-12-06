#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory, assertArtifactReady } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile, acquireMutationLock } from './lib/runtime-context.mjs';
/**
 * generate-resume-docx.mjs â€” Full typography spec: FT Tier A/B + Contract
 *
 * Usage:
 *   node generate-resume-docx.mjs <dir>            # FT Tier A (default)
 *   node generate-resume-docx.mjs <dir> --tier b   # FT Tier B (2-page overflow fallback)
 *   node generate-resume-docx.mjs --all [--tier b] # batch configured output dirs
 *
 * Contract tier: auto-detected when dir path contains "[C]"
 *
 * Units throughout:
 *   DXA = TWA = 1 twip = 1/20 pt = 1/1440 inch  (used for indents, widths, margins, spacing)
 *   half-point = docx `size` unit  (size 20 = 10 pt, size 19 = 9.5 pt, size 18 = 9 pt, etc.)
 */
import { Document, Packer, Paragraph, TextRun, BorderStyle, AlignmentType,
         Table, TableRow, TableCell, WidthType, LevelFormat } from 'docx';
import fs   from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

function candidateFileStem(fullName) {
  const stem = fullName
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (!stem) throw new Error('candidate.full_name cannot produce a safe document filename.');
  return stem;
}

function configuredContactLine(config) {
  return [
    config.contact.email,
    config.contact.phone,
    ...config.contact.links.map(link => link.text),
  ].filter(Boolean).join(' · ');
}

function configuredTitleLine(sourceTitle, config) {
  const role = sourceTitle.split(/\s*\|\s*/)[0].trim();
  return config.header.location ? `${role} | ${config.header.location}` : role;
}

// â”€â”€ Page geometry (DXA) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const PAGE_W    = 12240;               // 8.5 in Ã— 1440
const PAGE_H    = 15840;               // 11 in Ã— 1440
const MARGIN_LR = 864;                 // 0.6 in L and R
const MARGIN_T  = 580;                 // â‰ˆ 0.403 in top
const MARGIN_B  = 432;                 // 0.3 in bottom
const CW        = PAGE_W - MARGIN_LR * 2;  // 10512 DXA â‰ˆ 7.3 in usable width

const FONT        = 'Calibri';
const LINE_RULE   = 'exact';
const BULLET_LEFT = 360;               // DXA
const BULLET_HANG = 180;               // DXA
const EXP_PCT     = 0.74;             // 74 / 26 column split

// Section header spacing (TWA)
const SEC_BEFORE = 80;    // 4 pt
const SEC_AFTER  = 30;    // 1.5 pt

// Header block spacing (TWA)
const HDR_LINE          = 240;
const HDR_NAME_AFTER    = 80;
const HDR_TITLE_AFTER   = 80;
const HDR_CONTACT_AFTER = 120;

// Cover letter: 18 pt between every block (18 Ã— 20 TWA = 360)
const CL_BLOCK = 360;
const CL_LINE  = 310;

// â”€â”€ Color palette â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const C = {
  name:        '1A1A1A',
  section:     '131A22',
  body:        '111111',
  company:     '111111',
  label:       '333333',
  meta:        '444444',
  env:         '555555',
  findingCtx:  '555555',
  title:       '555555',
  contactFT:   '606060',
  contactCT:   '777777',
  rule:        'C2541A',
  ctSkillLabel:'1A1A1A',
};

// â”€â”€ Typography tiers (all font sizes in half-points) â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
//
// Invariants that must hold at every tier:
//   sec > co > body always
//   co  = body + 1 always
//   ct  = body - 2 always (FT)
//   fctx = body - 2 always (FT)
//   name >= body + 8 always
//   BULLET_HANG = BULLET_LEFT / 2 always
//   line / body ratio must stay 1.25 â€“ 1.45
//
export const TIER = {
  a: {
    nm: 30, ti: 20, ct: 18, sec: 22, body: 20, co: 21, fctx: 18,
    line: 270,                           // 270 / 20 = 13.5 pt  (ratio 1.35) âœ“
    contactColor: C.contactFT,
    allCaps: true, envIndent: 360, twoColSkills: true, summaryBullets: false,
  },
  b: {
    nm: 28, ti: 18, ct: 16, sec: 21, body: 19, co: 20, fctx: 17,
    line: 240,                           // 240 / 19 = 12.6 pt  (ratio 1.26) âœ“
    contactColor: C.contactFT,
    allCaps: true, envIndent: 360, twoColSkills: true, summaryBullets: false,
  },
  contract: {
    nm: 28, ti: 18, ct: 20, sec: 20, body: 20, co: 20, fctx: 20,
    line: 270,                           // fixed â€” no tier switching for contract
    contactColor: C.contactCT,
    allCaps: false, envIndent: 60, twoColSkills: false, summaryBullets: true,
  },
};

// â”€â”€ Border constants â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const NONE_B  = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORD = { top: NONE_B, bottom: NONE_B, left: NONE_B, right: NONE_B };

// â”€â”€ Primitive helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const run = (text, T, o = {}) =>
  new TextRun(Object.assign({ text, font: FONT, size: T.body, color: C.body }, o));

function sectionHdr(text, T) {
  return new Paragraph({
    spacing: { before: SEC_BEFORE, after: SEC_AFTER, line: T.line, lineRule: LINE_RULE },
    border: { bottom: { style: BorderStyle.SINGLE, size: 3, color: C.rule, space: 1 } },
    children: [new TextRun({ text: text.toUpperCase(), font: FONT,
      size: T.sec, bold: true, color: C.section })],
  });
}

// Inline-bold aware bullet paragraph
function bulletPara(text, T, afterTWA = 0) {
  const parts = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(run(text.slice(last, m.index), T));
    parts.push(run(m[1], T, { bold: true }));
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(run(text.slice(last), T));
  if (!parts.length) parts.push(run(text, T));
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterTWA, line: T.line, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children: parts,
  });
}

// Contract summary bullet â€” 10pt, left-aligned, slightly tighter line spacing
// Used when T.summaryBullets === true and section is 'summary'
const SUM_BULLET_SIZE = 20; // 10pt in half-points
function summaryBulletPara(text, T, afterTWA = 0) {
  const parts = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(new TextRun({ text: text.slice(last, m.index), font: FONT, size: SUM_BULLET_SIZE, color: C.body }));
    parts.push(new TextRun({ text: m[1], font: FONT, size: SUM_BULLET_SIZE, bold: true, color: C.body }));
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(new TextRun({ text: text.slice(last), font: FONT, size: SUM_BULLET_SIZE, color: C.body }));
  if (!parts.length) parts.push(new TextRun({ text, font: FONT, size: SUM_BULLET_SIZE, color: C.body }));
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterTWA, line: 240, lineRule: LINE_RULE },
    alignment: AlignmentType.LEFT,
    children: parts,
  });
}

// 74 / 26 two-column table row
function twoCol(leftRuns, rightRuns, T, before = 0, after = 0) {
  const lw = Math.floor(CW * EXP_PCT);
  const rw = CW - lw;
  return new Table({
    rows: [new TableRow({ children: [
      new TableCell({
        width: { size: lw, type: WidthType.DXA }, borders: NO_BORD,
        children: [new Paragraph({
          spacing: { before, after, line: T.line, lineRule: LINE_RULE },
          children: leftRuns,
        })],
      }),
      new TableCell({
        width: { size: rw, type: WidthType.DXA }, borders: NO_BORD,
        children: [new Paragraph({
          alignment: AlignmentType.RIGHT,
          spacing: { before, after, line: T.line, lineRule: LINE_RULE },
          children: rightRuns,
        })],
      }),
    ]})],
    width: { size: CW, type: WidthType.DXA }, borders: NO_BORD,
  });
}

// 50 / 50 skills row â€” splits "Category: items" into label (bold) + values
function skillsRow(left, right, T) {
  const hw = Math.floor(CW / 2);
  function cell(text) {
    const ci = text.indexOf(':');
    if (ci < 0) return [new TextRun({ font: FONT, text, size: T.body, color: C.body })];
    return [
      new TextRun({ font: FONT, text: text.slice(0, ci + 1), size: T.body, bold: true, color: C.label }),
      new TextRun({ font: FONT, text: text.slice(ci + 1), size: T.body, color: C.body }),
    ];
  }
  return new Table({
    rows: [new TableRow({ children: [
      new TableCell({
        width: { size: hw, type: WidthType.DXA }, borders: NO_BORD,
        children: [new Paragraph({
          spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
          children: cell(left),
        })],
      }),
      new TableCell({
        width: { size: CW - hw, type: WidthType.DXA }, borders: NO_BORD,
        children: [new Paragraph({
          spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
          children: cell(right),
        })],
      }),
    ]})],
    width: { size: CW, type: WidthType.DXA }, borders: NO_BORD,
  });
}

// Single-column skill line (contract) â€” "Category: items"
function skillLineSingle(text, T) {
  const ci = text.indexOf(':');
  if (ci < 0) return new Paragraph({
    spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
    children: [new TextRun({ font: FONT, text, size: T.body, color: C.body })],
  });
  return new Paragraph({
    spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
    children: [
      new TextRun({ font: FONT, text: text.slice(0, ci + 1), size: T.body, bold: true, color: C.ctSkillLabel }),
      new TextRun({ font: FONT, text: text.slice(ci + 1), size: T.body, color: C.body }),
    ],
  });
}

// Inline-bold aware prose paragraph
function prosePara(text, T, opts = {}) {
  const parts = [];
  const re = /\*\*(.+?)\*\*/g;
  let last = 0, m;
  while ((m = re.exec(text)) !== null) {
    if (m.index > last) parts.push(run(text.slice(last, m.index), T));
    parts.push(run(m[1], T, { bold: true }));
    last = m.index + m[0].length;
  }
  if (last < text.length) parts.push(run(text.slice(last), T));
  if (!parts.length) parts.push(run(text, T));
  return new Paragraph(Object.assign({
    alignment: AlignmentType.JUSTIFIED,
    spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
    children: parts,
  }, opts));
}

// â”€â”€ Resume parser â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function parseResumeMd(content, T, config) {
  const lines  = content.split('\n');
  const els    = [];
  let i        = 0;
  let name     = '', titleLine = '', contactLine = '';
  let section  = '';   // current ## slug (lowercase)
  let skipSection = false;

  // â”€â”€ Header scan â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  while (i < lines.length) {
    const l = lines[i].trim();
    if (l.startsWith('# ')) {
      name = l.slice(2).replace(/\*\*/g, '').trim();
      i++; continue;
    }
    if (l === '' || l === '---') { i++; continue; }
    if (!titleLine && !l.startsWith('-') && !l.startsWith('|')) {
      const cl = l.replace(/\*\*/g, '').trim();
      if (cl.includes('|') && !cl.startsWith('|')) { titleLine = cl; i++; continue; }
    }
    if (!contactLine && !l.startsWith('-') && !l.startsWith('#') &&
        (l.includes('@') || l.includes('Â·') || l.includes('linkedin'))) {
      contactLine = l.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
      i++; continue;
    }
    break;
  }

  name = config.header.name;
  titleLine = configuredTitleLine(titleLine, config);
  contactLine = configuredContactLine(config);

  // â”€â”€ Header render â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  if (name) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: HDR_NAME_AFTER, line: HDR_LINE, lineRule: LINE_RULE },
    children: [new TextRun({
      text: T.allCaps ? name.toUpperCase() : name,
      font: FONT, size: T.nm, bold: true, color: C.name,
    })],
  }));
  if (titleLine) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: HDR_TITLE_AFTER, line: HDR_LINE, lineRule: LINE_RULE },
    children: [new TextRun({ text: titleLine, font: FONT, size: T.ti, color: C.title })],
  }));
  if (contactLine) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: { before: 0, after: HDR_CONTACT_AFTER, line: HDR_LINE, lineRule: LINE_RULE },
    // NO border/rule on contact line â€” spec: "NO border/rule ever"
    children: [new TextRun({ text: contactLine, font: FONT, size: T.ct, color: T.contactColor })],
  }));

  // â”€â”€ Body â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
  while (i < lines.length) {
    const l = lines[i].trim();

    if (l === '' || l === '---') { i++; continue; }

    // ## Section header â€” track slug for context-sensitive rendering
    if (l.startsWith('## ')) {
      section = l.slice(3).replace(/\*\*/g, '').trim().toLowerCase();
      skipSection = !config.evidence.include
        && Boolean(config.evidence.title)
        && section === config.evidence.title.toLowerCase();
      if (skipSection) {
        i++;
        continue;
      }
      els.push(sectionHdr(section, T));
      i++; continue;
    }

    if (skipSection) { i++; continue; }

    // ### Company | Location  OR  ### Institution (no right column)
    if (l.startsWith('### ')) {
      const h     = l.slice(4).replace(/\*\*/g, '');
      const parts = h.split(/\s*\|\s*/);
      if (parts.length >= 2) {
        els.push(twoCol(
          [new TextRun({ font: FONT, text: parts[0].trim(), size: T.co, bold: true, color: C.company })],
          [new TextRun({ font: FONT, text: parts.slice(1).join(' | ').trim(), size: T.body, color: C.meta })],
          T, 60, 0,
        ));
      } else {
        els.push(new Paragraph({
          spacing: { before: 60, after: 0, line: T.line, lineRule: LINE_RULE },
          children: [new TextRun({ font: FONT, text: h.trim(), size: T.co, bold: true, color: C.company })],
        }));
      }
      i++; continue;
    }

    // *Job title | Start â€“ End*  OR  *Degree*  (italic line)
    if (l.startsWith('*') && !l.startsWith('**')) {
      const r     = l.replace(/^\*+|\*+$/g, '').trim();
      const parts = r.split(/\s*\|\s*/);
      if (parts.length >= 2) {
        els.push(twoCol(
          [new TextRun({ font: FONT, text: parts[0].trim(), size: T.body, italics: true, color: C.meta })],
          [new TextRun({ font: FONT, text: parts.slice(1).join(' | ').trim(), size: T.body, color: C.meta })],
          T,
        ));
      } else {
        els.push(new Paragraph({
          spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
          children: [new TextRun({ font: FONT, text: r, size: T.body, italics: true, color: C.meta })],
        }));
      }
      i++; continue;
    }

    // Skills section â€” "Category: items | Category: items"  OR single line
    if (section.startsWith('skill') && l.includes(':') && !l.startsWith('#') && !l.startsWith('-')) {
      if (T.twoColSkills && l.includes(' | ')) {
        const idx = l.indexOf(' | ');
        els.push(skillsRow(l.slice(0, idx).trim(), l.slice(idx + 3).trim(), T));
      } else {
        els.push(skillLineSingle(l, T));
      }
      i++; continue;
    }

    // **Environment:** values  (FT indent 360 DXA; Contract indent 60 DXA)
    if (/^\*\*Environment[:\s]/i.test(l)) {
      const raw = l
        .replace(/^\*\*Environment:\*\*\s*/i, '')
        .replace(/^\*\*Environment:\s+\*\*\s*/i, '')
        .trim();
      els.push(new Paragraph({
        indent: { left: T.envIndent },
        spacing: { before: 0, after: 0, line: T.line, lineRule: LINE_RULE },
        children: [
          new TextRun({ font: FONT, text: 'Environment: ', size: T.body, bold: true, color: C.label }),
          new TextRun({ font: FONT, text: raw, size: T.body, italics: true, color: C.env }),
        ],
      }));
      i++; continue;
    }

    // **Bold** lines: finding title+context, category labels, project names
    if (l.startsWith('**') && !l.startsWith('- ')) {
      // Finding: "**Title** - Context"  OR  "**Title - Context**"
      const mA = l.match(/^\*\*(.+?)\*\*\s+-\s+(.+)$/);
      const mB = l.match(/^\*\*(.+?)\s+-\s+(.+?)\*\*\s*$/);
      const mf = mA || mB;
      if (mf) {
        const [, ftitle, fctx] = mf;
        els.push(twoCol(
          [new TextRun({ font: FONT, text: ftitle.trim(), size: T.body, bold: true, color: C.body })],
          [new TextRun({ font: FONT, text: fctx.trim(), size: T.fctx, italics: true, color: C.findingCtx })],
          T, 80, 0,
        ));
        i++; continue;
      }

      // Category label (Bold + Italic) OR Project name (Bold only)
      const inner     = l.replace(/^\*\*|\*\*$/g, '').trim();
      const isProject = section.startsWith('project');
      els.push(new Paragraph({
        spacing: { before: 80, after: 40, line: T.line, lineRule: LINE_RULE },
        children: [new TextRun({
          font: FONT, text: inner, size: T.body, bold: true,
          italics: !isProject,   // category label = Bold + Italic; project name = Bold only
          color: C.label,
        })],
      }));
      i++; continue;
    }

    // Bullet / list item
    if (l.startsWith('- ') || l.startsWith('â€¢ ')) {
      const bt   = l.replace(/^[-â€¢]\s+/, '').trim();
      const next = lines[i + 1]?.trim() ?? '';
      const isLast = !next.startsWith('-') && !next.startsWith('â€¢');
      // Contract: summary bullets get special 10pt/left-aligned rendering
      if (T.summaryBullets && section.startsWith('summary')) {
        els.push(summaryBulletPara(bt, T, isLast ? 2 : 0));
      } else {
        els.push(bulletPara(bt, T, isLast ? 2 : 0));
      }
      i++; continue;
    }

    // Skip markdown table rows
    if (l.startsWith('|')) { i++; continue; }

    // Prose paragraph (summary, cert lines, plain text)
    if (l) els.push(prosePara(l, T));

    i++;
  }
  return els;
}

// â”€â”€ Cover letter parser â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function parseCoverLetterMd(content, T, config) {
  const lines     = content.split('\n');
  const els       = [];
  let name        = '', titleLine = '', contactLine = '';
  let dateLine    = '';
  const addrLines = [];
  let salutation  = '';
  const bodyParas = [];
  let cur         = '';
  let phase       = 'header';   // header â†’ date â†’ addr â†’ body

  for (const line of lines) {
    const t = line.trim();

    if (phase === 'header') {
      if (t.startsWith('# '))  { name = t.slice(2).replace(/\*\*/g, '').trim(); continue; }
      if (t === '' || t === '---') continue;
      if (!titleLine && t.replace(/\*\*/g, '').includes('|')) {
        titleLine = t.replace(/\*\*/g, '').trim(); continue;
      }
      if (!contactLine && (t.includes('@') || t.includes('Â·') || t.includes('linkedin'))) {
        contactLine = t.replace(/\*\*/g, '').replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
        phase = 'date'; continue;
      }
      continue;
    }

    if (phase === 'date') {
      if (t === '') continue;
      if (t.match(/^(January|February|March|April|May|June|July|August|September|October|November|December)/)) {
        dateLine = t; phase = 'addr'; continue;
      }
      if (t.startsWith('Dear ')) { salutation = t; phase = 'body'; continue; }
      continue;
    }

    if (phase === 'addr') {
      if (t === '') continue;
      if (t.startsWith('Dear ')) { salutation = t; phase = 'body'; continue; }
      addrLines.push(t);
      continue;
    }

    if (phase === 'body') {
      if (t === '') {
        if (cur.trim()) { bodyParas.push(cur.trim()); cur = ''; }
        continue;
      }
      // Stop at signature (bold name line)
      const plain = t.replace(/\*\*/g, '').trim();
      const isConfiguredName = plain.toLocaleLowerCase()
        === config.contact.full_name.toLocaleLowerCase();
      const isSignatureName = t.startsWith('**')
        && t.endsWith('**')
        && (bodyParas.length > 0 || cur.trim());
      const isSignatureContact = t.includes('@') && (bodyParas.length > 0 || cur.trim());
      if (isConfiguredName || isSignatureName || isSignatureContact) break;
      cur += (cur ? ' ' : '') + t.replace(/\*\*/g, '');
    }
  }
  if (cur.trim()) bodyParas.push(cur.trim());

  name = config.header.name;
  titleLine = configuredTitleLine(titleLine, config);
  contactLine = configuredContactLine(config);

  const sp = (after, line = CL_LINE) => ({ before: 0, after, line, lineRule: LINE_RULE });

  // Header â€” NO border on contact line (spec: "NO border/rule ever")
  if (name) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(HDR_NAME_AFTER, HDR_LINE),
    children: [new TextRun({ text: name.toUpperCase(), font: FONT, size: T.nm, bold: true, color: C.name })],
  }));
  if (titleLine) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(HDR_TITLE_AFTER, HDR_LINE),
    children: [new TextRun({ text: titleLine, font: FONT, size: T.ti, color: C.title })],
  }));
  if (contactLine) els.push(new Paragraph({
    alignment: AlignmentType.CENTER,
    spacing: sp(HDR_CONTACT_AFTER, HDR_LINE),
    children: [new TextRun({ text: contactLine, font: FONT, size: T.ct, color: T.contactColor })],
  }));

  // Date (18pt gap after)
  if (dateLine) els.push(new Paragraph({
    spacing: sp(CL_BLOCK),
    children: [run(dateLine, T, { color: C.meta })],
  }));

  // Address block (18pt gap after last line)
  for (let ai = 0; ai < addrLines.length; ai++) {
    if (!addrLines[ai]) continue;
    const isLast = ai === addrLines.length - 1;
    els.push(new Paragraph({
      spacing: sp(isLast ? CL_BLOCK : 0),
      children: [run(addrLines[ai], T)],
    }));
  }

  // Salutation (18pt gap after)
  if (salutation) els.push(new Paragraph({
    spacing: sp(CL_BLOCK),
    children: [run(salutation, T)],
  }));

  // Body paragraphs P1â€“P4 (18pt gap after each)
  for (const p of bodyParas) {
    if (p.length < 5) continue;
    els.push(new Paragraph({
      alignment: AlignmentType.JUSTIFIED,
      spacing: sp(CL_BLOCK),
      children: [run(p, T)],
    }));
  }

  // Signature: bold name line, then plain contact line (NO bold)
  els.push(new Paragraph({
    spacing: sp(0),
    children: [new TextRun({ font: FONT, text: config.contact.full_name,
      size: T.body, bold: true, color: C.body })],
  }));
  els.push(new Paragraph({
    spacing: sp(0),
    children: [run(configuredContactLine(config), T)],
  }));

  return els;
}

// â”€â”€ Document builder â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function buildDocx(elements) {
  return new Document({
    numbering: {
      config: [{
        reference: 'bullets',
        levels: [{
          level: 0,
          format: LevelFormat.BULLET,
          text: '\u2022',
          alignment: AlignmentType.LEFT,
          style: { paragraph: { indent: { left: BULLET_LEFT, hanging: BULLET_HANG } } },
        }],
      }],
    },
    sections: [{
      properties: {
        page: {
          size:   { width: PAGE_W, height: PAGE_H },
          margin: { top: MARGIN_T, bottom: MARGIN_B, left: MARGIN_LR, right: MARGIN_LR },
        },
      },
      children: elements,
    }],
  });
}

// â”€â”€ Tier detection â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function detectTier(dirPath, args) {
  // Contract: path segment starts with "[C]"
  if (/[\\/]\[C\][\s\\/]/i.test(dirPath) || /^\[C\]/i.test(path.basename(path.dirname(dirPath)))) {
    return TIER.contract;
  }
  // Explicit Tier B flag
  const ti = args.indexOf('--tier');
  if (ti >= 0 && args[ti + 1] === 'b') return TIER.b;
  return TIER.a;
}

// â”€â”€ Process one directory â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export async function generateDocxForDirectory(dirPath, T, config, {lockToken} = {}) {
  assertArtifactReady(config, 'docx');
  const mutation = acquireMutationLock(config.root,{lockToken});
  try {
  assertCandidateMasterReady(config);
  dirPath = assertCandidateArtifactDirectory(config, dirPath);
  if (config.artifacts.docx !== true) {
    throw new Error('Artifact docx is disabled in config/documents.yml.');
  }
  dirPath = resolveContainedPath(
    config.paths.output_root,
    dirPath,
    'Role output directory',
  );
  if (!fs.existsSync(dirPath) || !fs.statSync(dirPath).isDirectory()) {
    throw new Error(`Role output directory does not exist: ${dirPath}`);
  }

  const rp      = path.join(dirPath, 'resume.md');
  const cp      = path.join(dirPath, 'cover-letter.md');
  const company = path.basename(path.dirname(dirPath));
  const role    = path.basename(dirPath);
  const label   = T === TIER.contract ? 'Contract' : T === TIER.b ? 'FT-B' : 'FT-A';
  const fileStem = candidateFileStem(config.contact.full_name);
  console.log(`[${label}] ${company}/${role}`);

  if (fs.existsSync(rp)) {
    const doc = buildDocx(parseResumeMd(fs.readFileSync(rp, 'utf-8'), T, config));
    fs.writeFileSync(
      path.join(dirPath, `${fileStem}-Resume.docx`),
      await Packer.toBuffer(doc),
    );
    console.log('  Resume DOCX written');
  }
  if (fs.existsSync(cp)) {
    if (!config.artifacts.cover_letter) {
      console.log('  Cover Letter DOCX skipped: artifacts.cover_letter is disabled.');
    } else {
      const doc = buildDocx(parseCoverLetterMd(fs.readFileSync(cp, 'utf-8'), T, config));
      fs.writeFileSync(
        path.join(dirPath, `${fileStem}-Cover-Letter.docx`),
        await Packer.toBuffer(doc),
      );
      console.log('  Cover Letter DOCX written');
    }
  }
  } finally { mutation.release(); }
}

// â”€â”€ Entry point â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
async function main() {
  lockRuntime(RUNTIME);
  const config = loadCandidateConfig(PROJECT_ROOT, {
    artifact: 'docx',
    requireCv: true,
  });
  const args     = RUNTIME.args;
  const nonFlags = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--tier');

  if (args.includes('--all')) {
    if (!fs.existsSync(config.paths.output_root)) return;
    for (const company of fs.readdirSync(config.paths.output_root, { withFileTypes: true })) {
      if (!company.isDirectory()) continue;
      const cd = path.join(config.paths.output_root, company.name);
      if (path.resolve(cd) === path.resolve(config.paths.staging_root)) continue;
      for (const role of fs.readdirSync(cd, { withFileTypes: true })) {
        if (!role.isDirectory()) continue;
        const rd = path.join(cd, role.name);
        await generateDocxForDirectory(rd, detectTier(rd, args), config);
      }
    }
  } else if (nonFlags[0]) {
    const dir = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, nonFlags[0]),
      'Role output directory',
    );
    await generateDocxForDirectory(dir, detectTier(dir, args), config);
  } else {
    console.log('Usage:');
    console.log('  node generate-resume-docx.mjs <dir>            # FT Tier A (default)');
    console.log('  node generate-resume-docx.mjs <dir> --tier b   # FT Tier B (overflow fallback)');
    console.log('  node generate-resume-docx.mjs --all [--tier b] # batch all dirs');
    console.log('Contract tier is auto-detected from path containing [C]');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
