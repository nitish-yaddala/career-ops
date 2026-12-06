// =============================================================================
// CONTRACT RESUME RENDER TEMPLATE
// =============================================================================
// HOW TO USE THIS FILE:
//   1. Fill in the DATA SECTION below (everything between the DATA START and
//      DATA END markers). Do not touch anything outside those markers.
//   2. Run: node skills/resume/render-contract.js "<role-directory>"
//   3. Output: candidate-safe Resume.docx inside the configured role directory.
//
// DO NOT MODIFY:
//   - Any constant below DATA END
//   - Any helper function
//   - The Document assembly skeleton
//   - The numbering config
//
// The rendering infrastructure is locked. Font sizes, spacing, numbering
// configs, and helper functions are pre-validated. Modify only the DATA SECTION.
// =============================================================================

const {
  Document, Paragraph, TextRun, Table, TableRow, TableCell,
  AlignmentType, BorderStyle, WidthType, VerticalAlign, LevelFormat,
  Packer
} = require('docx');
const fs = require('fs');
const path = require('path');

// =============================================================================
// ████████████████████████████████████████████████████████████████████████████
// DATA SECTION START — FILL THIS IN. DO NOT TOUCH ANYTHING BELOW DATA SECTION END.
// ████████████████████████████████████████████████████████████████████████████
// =============================================================================

// ── HEADER ───────────────────────────────────────────────────────────────────
let NAME           = '';
const ROLE_TITLE   = '';   // exact requisition title character-for-character
let CONTACT_LINE   = '';

// ── SUMMARY ──────────────────────────────────────────────────────────────────
// Each entry: plain string (no bold) OR { text: '...', kw: 'keyword to bold' }
// 10-15 bullets. Impact-first: outcome/finding/delivery in first 4 words.
// Last entry automatically gets SUMMARY_AFTER spacing — do not add it manually.
const SUMMARY_BULLETS = [
  // { text: 'Reduced review time by 30% across 4 product teams; built a reusable evidence workflow.', kw: 'evidence workflow' },
  // 'Delivered 12 decision-ready research reports using interviews and prototype tests.',
];

// ── SKILLS ───────────────────────────────────────────────────────────────────
// Array of [label, value] pairs. Rendered single-column, bold label + normal value.
// Every JD Must Have term must appear verbatim in at least one value string.
const SKILLS = [
  // ['Research', 'Interviews, usability testing, survey design'],
  // ['Delivery', 'Prototyping, design systems, documentation'],
  // ['Analysis', 'SQL, experiment design, reporting'],
];

// ── CONFIGURED EVIDENCE (conditional) ─────────────────────────────────────────
// Candidate context supplies the title and include toggle. Populate only with
// supported entries selected from the configured source.
// Each entry: { title, context, bullets[] }
// context = supported company, program, project, publication, or engagement label.
let INCLUDE_EVIDENCE = false;
let EVIDENCE_TITLE = '';
const EVIDENCE_ENTRIES = [
  // {
  //   title:   'Checkout research program',
  //   context: 'Northwind Studio',
  //   bullets: [
  //     'Reduced a documented task from 5 steps to 3 using moderated research.',
  //     'Enabled 2 product teams to reuse the findings through a structured repository.',
  //   ]
  // },
];

// ── EXPERIENCE ────────────────────────────────────────────────────────────────
// content_style: 'flat' or 'categorized'
//
// flat:        bullets: ['Bullet text', { text: 'Bullet with bold', kw: 'bold phrase' }]
// categorized: categories: [{ label: 'Web & API Testing', bullets: [...] }, ...]
//
// environment_line: plain string — tools, cloud services, languages for this engagement.
// REQUIRED on every engagement. Do not omit.
//
// Last bullet in each engagement automatically gets gap spacing — do not add manually.
const EXPERIENCE = [
  // {
  //   company:          'Northwind Studio',
  //   title:            'Product Designer',
  //   location:         'Remote',
  //   dates:            'Jan 2024 - Present',
  //   environment_line: 'Figma, interviews, usability testing, design system',
  //   content_style:    'categorized',
  //   categories: [
  //     {
  //       label: 'Research',
  //       bullets: [
  //         { text: 'Reduced checkout completion time by 20%; validated 3 prototypes with customer groups.', kw: 'customer groups' },
  //         'Produced 12 research reports that changed documented product priorities.',
  //       ]
  //     },
  //     {
  //       label: 'Delivery',
  //       bullets: [
  //         { text: 'Built a reusable component workflow; cut review time by 30% across 2 teams.', kw: 'component workflow' },
  //       ]
  //     },
  //   ]
  // },
  // {
  //   company:          'Blue Maple Labs',
  //   title:            'Research Associate',
  //   location:         'Remote',
  //   dates:            'Jun 2023 - Dec 2023',
  //   environment_line: 'Interviews, survey design, SQL, reporting',
  //   content_style:    'flat',
  //   bullets: [
  //     { text: 'Produced 8 customer studies; clarified 3 recurring adoption barriers.', kw: 'customer studies' },
  //     'Delivered a documented reporting workflow used in quarterly planning.',
  //   ]
  // },
];

// ── EDUCATION ─────────────────────────────────────────────────────────────────
// Array of { degree, institution, date }. Most recent first.
const EDUCATION = [
  // { degree: 'Master of Design', institution: 'Fictional Arts College', date: 'Dec 2023' },
  // { degree: 'Bachelor of Science', institution: 'Example State University', date: 'May 2022' },
];

// ── CERTIFICATIONS (conditional) ──────────────────────────────────────────────
// Set INCLUDE_CERTS = false to omit section entirely.
// certs: array of strings — full names preferred; abbreviations acceptable.
const INCLUDE_CERTS = true;
const CERTS = [
  // 'Fictional Accessibility Certificate',
  // 'Example Research Methods Credential',
];

// ── PROJECTS (conditional) ────────────────────────────────────────────────────
// Set INCLUDE_PROJECTS = false to omit section entirely.
// Each entry: { name, bullets[] } — bullets follow same format as experience bullets.
const INCLUDE_PROJECTS = false;
const PROJECTS = [
  // {
  //   name: 'Research Repository',
  //   bullets: [
  //     { text: 'Reduced duplicate research effort by centralizing tagged evidence for 4 teams.', kw: 'tagged evidence' },
  //   ]
  // },
];

// =============================================================================
// ████████████████████████████████████████████████████████████████████████████
// DATA SECTION END — DO NOT MODIFY ANYTHING BELOW THIS LINE.
// ████████████████████████████████████████████████████████████████████████████
// =============================================================================

// ── PAGE & MARGIN CONSTANTS ───────────────────────────────────────────────────
const PAGE_W   = 12240;
const PAGE_H   = 15840;
const MARGIN   = 864;
const MARGIN_T = 580;
const MARGIN_B = 432;
const CW       = PAGE_W - MARGIN * 2;   // 10512 DXA

// ── FONT & SIZE CONSTANTS ─────────────────────────────────────────────────────
// ALL body content is 10pt (BODY_SIZE = 20). No exceptions.
// Summary, Experience, Skills, Education, Certs, Findings, Projects — all BODY_SIZE.
// The only elements at different sizes are NAME (14pt) and ROLE_TITLE_SIZE (9pt).
const FONT             = 'Calibri';
const NAME_SIZE        = 28;         // 14pt — document name only
const TITLE_SIZE       = 18;         // 9pt  — role title / location header line only
const BODY_SIZE        = 20;         // 10pt — EVERYTHING else: bullets, summary, skills,
                                     //        env lines, catLabels, certs, education,
                                     //        findings, contact line, section headers
const SUM_SIZE         = BODY_SIZE;  // alias — sumBullet() uses BODY_SIZE; same size
const CONTACT_SIZE     = BODY_SIZE;
const SECTION_SIZE     = BODY_SIZE;
const COMPANY_SIZE     = BODY_SIZE;
const FINDING_CTX_SIZE = BODY_SIZE;

// ── COLOR CONSTANTS ───────────────────────────────────────────────────────────
const NAME_COLOR    = '#1A1A1A';
const TITLE_COLOR   = '#555555';
const CONTACT_COLOR = '#777777';
const SECTION_COLOR = '#131A22';
const BODY_COLOR    = '#111111';
const LABEL_COLOR   = '#333333';
const META_COLOR    = '#444444';
const COMPANY_COLOR = '#111111';
const ENV_COLOR     = '#555555';
const RULE_COLOR    = 'C2541A';      // no # — docx border color field

// ── LAYOUT CONSTANTS ──────────────────────────────────────────────────────────
const LINE          = 270;
const LINE_RULE     = 'exact';
const BULLET_LEFT   = 360;
const BULLET_HANG   = 180;
const SUBLABEL_INDENT = 60;
const EXP_LEFT_PCT  = 0.74;

// ── SPACING CONSTANTS ─────────────────────────────────────────────────────────
const HDR_NAME_AFTER    =  80;
const HDR_TITLE_AFTER   =  80;
const HDR_CONTACT_AFTER = 120;
const SUMMARY_AFTER     = 120;
const CERT_AFTER        = 160;
const SEC_HDR_BEFORE    =  44;
const SEC_HDR_AFTER     =  12;

// ── BORDER HELPERS ────────────────────────────────────────────────────────────
const NONE      = { style: BorderStyle.NONE, size: 0, color: 'FFFFFF' };
const NO_BORDER = { top: NONE, bottom: NONE, left: NONE, right: NONE };

// =============================================================================
// HELPER FUNCTIONS — DO NOT MODIFY
// =============================================================================

function sanitizeBullet(text) {
  text = text.replace(/\u2014/g, '; ');
  text = text.replace(/ -- /g, '; ');
  text = text.replace(/(\w) - (\w)/g, '$1; $2');
  return text;
}

function safe(text) {
  if (!text || !text.trim()) return null;
  return sanitizeBullet(text.trim());
}

function contractBulletCheck(text) {
  const banned = [
    'responsible for','worked on','participated in','assisted with',
    'helped with','supported','involved in','worked with','familiar with',
    'applied ','experienced in','knowledge of','strong background in',
    'helped to','was responsible',
  ];
  const deliverable = [
    'delivered','authored','built','produced','wrote','configured','deployed',
    'developed','generated','published','completed','instrumented','hardened',
    'profiled','designed','advised','reviewed','identified','discovered',
    'assessed','validated',
  ];
  const lower = text.toLowerCase();
  for (const p of banned) {
    if (lower.startsWith(p)) return { pass: false, reason: `Banned opener: "${p}"` };
  }
  if (!deliverable.some(v => lower.startsWith(v))) {
    return { pass: 'warn', reason: 'No deliverable verb detected' };
  }
  return { pass: true };
}

// TextRun — always BODY_SIZE, always FONT
function txt(text, opts) {
  return new TextRun(Object.assign({ text, font: FONT, size: BODY_SIZE, color: BODY_COLOR }, opts || {}));
}

// Section header paragraph
function hdr(text) {
  return new Paragraph({
    spacing: { before: SEC_HDR_BEFORE, after: SEC_HDR_AFTER, line: LINE, lineRule: LINE_RULE },
    border: { bottom: { style: BorderStyle.SINGLE, size: 6, color: RULE_COLOR, space: 1 } },
    children: [new TextRun({ text: text.toUpperCase(), font: FONT, size: SECTION_SIZE, bold: true, color: SECTION_COLOR })]
  });
}

// Document header — returns ARRAY, spread required
function documentHeader(name, roleTitle, contactLine) {
  return [
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_NAME_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: name, font: FONT, size: NAME_SIZE, bold: true, color: NAME_COLOR })]
    }),
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_TITLE_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: roleTitle, font: FONT, size: TITLE_SIZE, color: TITLE_COLOR })]
    }),
    // CRITICAL: NO border on this paragraph. Ever.
    new Paragraph({
      alignment: AlignmentType.CENTER,
      spacing: { before: 0, after: HDR_CONTACT_AFTER, line: LINE, lineRule: LINE_RULE },
      children: [new TextRun({ text: contactLine, font: FONT, size: CONTACT_SIZE, color: CONTACT_COLOR })]
    }),
  ];
}

// Summary bullet — 10pt (SUM_SIZE = BODY_SIZE), justified, bullet list
// kw: single string or array of strings to bold; omit or pass null for no bold
function sumBullet(text, kw, afterDxa) {
  afterDxa = afterDxa || 0;
  const kws = kw ? (Array.isArray(kw) ? kw : [kw]) : [];
  const makeRun = (t, bold) => new TextRun({ text: t, font: FONT, size: SUM_SIZE, bold: !!bold, color: BODY_COLOR });
  let children;
  if (kws.length === 0) {
    children = [makeRun(text)];
  } else {
    const matches = kws.map(k => ({ idx: text.indexOf(k), kw: k }))
                       .filter(m => m.idx !== -1)
                       .sort((a, b) => a.idx - b.idx);
    children = [];
    let cursor = 0;
    for (const { idx, kw: k } of matches) {
      if (idx > cursor) children.push(makeRun(text.slice(cursor, idx)));
      children.push(makeRun(k, true));
      cursor = idx + k.length;
    }
    if (cursor < text.length) children.push(makeRun(text.slice(cursor)));
  }
  return new Paragraph({
    numbering: { reference: 'sumBullets', level: 0 },
    spacing: { before: 0, after: afterDxa, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children
  });
}

// Body bullet — plain
function bullet(text, afterDxa) {
  afterDxa = afterDxa || 0;
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterDxa, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children: [txt(text)]
  });
}

// Body bullet with bold keyword(s) — kw: string or array
function bks(text, kw, afterDxa) {
  afterDxa = afterDxa || 0;
  const kws = Array.isArray(kw) ? kw : [kw];
  const matches = kws.map(k => ({ idx: text.indexOf(k), kw: k }))
                     .filter(m => m.idx !== -1)
                     .sort((a, b) => a.idx - b.idx);
  if (matches.length === 0) return bullet(text, afterDxa);
  const children = [];
  let cursor = 0;
  for (const { idx, kw: k } of matches) {
    if (idx > cursor) children.push(txt(text.slice(cursor, idx)));
    children.push(txt(k, { bold: true }));
    cursor = idx + k.length;
  }
  if (cursor < text.length) children.push(txt(text.slice(cursor)));
  return new Paragraph({
    numbering: { reference: 'bullets', level: 0 },
    spacing: { before: 0, after: afterDxa, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.JUSTIFIED,
    children
  });
}

// Render a bullet entry: plain string or { text, kw } object
function bulletEntry(entry, afterDxa) {
  afterDxa = afterDxa || 0;
  if (typeof entry === 'string') return bullet(safe(entry), afterDxa);
  return bks(safe(entry.text), entry.kw, afterDxa);
}

// Category label (Option B categorized engagements)
function catLabel(text) {
  return new Paragraph({
    spacing: { before: 100, after: 40, line: LINE, lineRule: LINE_RULE },
    indent: { left: SUBLABEL_INDENT },
    children: [new TextRun({ text, font: FONT, size: BODY_SIZE, bold: true, italics: true, color: LABEL_COLOR })]
  });
}

// Environment line — bold prefix + italic values
function environmentLine(text) {
  return new Paragraph({
    spacing: { before: 20, after: 20, line: LINE, lineRule: LINE_RULE },
    indent: { left: SUBLABEL_INDENT },
    children: [
      new TextRun({ text: 'Environment: ', font: FONT, size: BODY_SIZE, bold: true, color: LABEL_COLOR }),
      new TextRun({ text: text, font: FONT, size: BODY_SIZE, italics: true, color: ENV_COLOR })
    ]
  });
}

// Two-column invisible table
function twoCol(leftChildren, rightChildren, lw) {
  lw = lw || Math.floor(CW * EXP_LEFT_PCT);
  const rw = CW - lw;
  return new Table({
    width: { size: CW, type: WidthType.DXA },
    columnWidths: [lw, rw],
    borders: { top: NONE, bottom: NONE, left: NONE, right: NONE, insideH: NONE, insideV: NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width: { size: lw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 }, children: leftChildren }),
      new TableCell({ width: { size: rw, type: WidthType.DXA }, borders: NO_BORDER, margins: { top:0,bottom:0,left:0,right:0 }, verticalAlign: VerticalAlign.TOP, children: rightChildren }),
    ]})]
  });
}

// Engagement header — client/location row + title/dates row
function engagementHeader(client, title, loc, dates) {
  return twoCol(
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:client, font:FONT, size:COMPANY_SIZE, bold:true, color:COMPANY_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, children:[new TextRun({ text:title,  font:FONT, size:BODY_SIZE,   italics:true, color:META_COLOR  })] }),
    ],
    [
      new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:loc,   font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
      new Paragraph({ spacing:{before:0,after:0, line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT, children:[new TextRun({ text:dates, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
    ]
  );
}

// Skills section — single-column labeled groups — returns ARRAY, spread required
function skillsSection(pairs) {
  return pairs.map(([label, value]) =>
    new Paragraph({
      spacing: { before: 0, after: 60, line: LINE, lineRule: LINE_RULE },
      alignment: AlignmentType.LEFT,
      children: [
        new TextRun({ text: label + ':  ', font: FONT, size: BODY_SIZE, bold: true,  color: '#1A1A1A' }),
        new TextRun({ text: value,         font: FONT, size: BODY_SIZE, bold: false, color: BODY_COLOR }),
      ]
    })
  );
}

// Notable finding block — returns ARRAY, spread required
function findingBlock(title, context, bullets_arr, isLastBlock) {
  // Strip banned context phrases
  const cleanCtx = context.replace(/\s*[/|—]\s*.*/g, '').trim();
  const lw = Math.floor(CW * EXP_LEFT_PCT), rw = CW - lw;
  const headerRow = new Table({
    width: { size: CW, type: WidthType.DXA }, columnWidths: [lw, rw],
    borders: { top:NONE,bottom:NONE,left:NONE,right:NONE,insideH:NONE,insideV:NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width:{size:lw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        children:[new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE},
          children:[new TextRun({ text:title, font:FONT, size:BODY_SIZE, bold:true, color:BODY_COLOR })] })] }),
      new TableCell({ width:{size:rw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        children:[new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT,
          children:[new TextRun({ text:cleanCtx, font:FONT, size:FINDING_CTX_SIZE, italics:true, color:'555555' })] })] }),
    ]})]
  });
  const lastIdx = bullets_arr.length - 1;
  const bulletEls = bullets_arr.map((b, i) => {
    const check = contractBulletCheck(b);
    if (!check.pass || check.pass === 'warn') {
      console.warn(`FINDING BULLET [${check.pass === 'warn' ? 'WARN' : 'FAIL'}]: "${b.slice(0,60)}" — ${check.reason}`);
    }
    return bullet(sanitizeBullet(b), i === lastIdx ? (isLastBlock ? 40 : 20) : 0);
  });
  return [headerRow, ...bulletEls];
}

// Education block — two-column invisible table — single Table element (no spread)
function educationBlock(degree, institution, date, isLast) {
  const lw = Math.floor(CW * EXP_LEFT_PCT), rw = CW - lw;
  return new Table({
    width: { size: CW, type: WidthType.DXA }, columnWidths: [lw, rw],
    borders: { top:NONE,bottom:NONE,left:NONE,right:NONE,insideH:NONE,insideV:NONE },
    rows: [new TableRow({ children: [
      new TableCell({ width:{size:lw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        children:[
          new Paragraph({ spacing:{before:0,after:20,line:LINE,lineRule:LINE_RULE},
            children:[new TextRun({ text:degree, font:FONT, size:BODY_SIZE, bold:true, color:BODY_COLOR })] }),
          new Paragraph({ spacing:{before:0,after:isLast?0:60,line:LINE,lineRule:LINE_RULE},
            children:[new TextRun({ text:institution, font:FONT, size:BODY_SIZE, color:META_COLOR })] }),
        ]
      }),
      new TableCell({ width:{size:rw,type:WidthType.DXA}, borders:NO_BORDER, margins:{top:0,bottom:0,left:0,right:0},
        verticalAlign:VerticalAlign.TOP,
        children:[new Paragraph({ spacing:{before:0,after:0,line:LINE,lineRule:LINE_RULE}, alignment:AlignmentType.RIGHT,
          children:[new TextRun({ text:date, font:FONT, size:BODY_SIZE, color:META_COLOR })] })]
      }),
    ]})]
  });
}

// Certifications line — single paragraph
function certLine(certs) {
  return new Paragraph({
    spacing: { before: 0, after: CERT_AFTER, line: LINE, lineRule: LINE_RULE },
    alignment: AlignmentType.LEFT,
    children: [new TextRun({ text: certs.join(' \u00B7 '), font: FONT, size: BODY_SIZE, color: BODY_COLOR })]
  });
}

// Project block — returns ARRAY, spread required
function projectBlock(name, bullets_arr, isLast) {
  const namePara = new Paragraph({
    spacing: { before: 0, after: 80, line: LINE, lineRule: LINE_RULE },
    children: [new TextRun({ text: name, font: FONT, size: BODY_SIZE, bold: true, color: BODY_COLOR })]
  });
  const lastIdx = bullets_arr.length - 1;
  const bulletEls = bullets_arr.map((b, i) =>
    bulletEntry(b, i === lastIdx ? (isLast ? 0 : 60) : 0)
  );
  return [namePara, ...bulletEls];
}

// =============================================================================
// EXPERIENCE RENDERER — DO NOT MODIFY
// =============================================================================

function renderExperience(engagements) {
  const out = [];
  const lastEngIdx = engagements.length - 1;
  for (let ei = 0; ei < engagements.length; ei++) {
    const eng = engagements[ei];
    const isLastEng = ei === lastEngIdx;

    // Validate
    if (!eng.environment_line) {
      throw new Error(`HALT: environment_line missing on engagement "${eng.company}". Add it before rendering.`);
    }

    // Check bullets
    const allBullets = eng.content_style === 'categorized'
      ? eng.categories.flatMap(c => c.bullets)
      : eng.bullets;
    for (const b of allBullets) {
      const text = typeof b === 'string' ? b : b.text;
      const check = contractBulletCheck(text);
      if (!check.pass || check.pass === 'warn') {
        console.warn(`BULLET [${check.pass === 'warn' ? 'WARN' : 'FAIL'}] ${eng.company}: "${text.slice(0,60)}" — ${check.reason}`);
      }
    }

    out.push(engagementHeader(eng.company, eng.title, eng.location, eng.dates));
    out.push(environmentLine(eng.environment_line));

    if (eng.content_style === 'flat') {
      const bullets_arr = eng.bullets;
      const lastIdx = bullets_arr.length - 1;
      for (let i = 0; i < bullets_arr.length; i++) {
        const afterDxa = i === lastIdx ? (isLastEng ? 0 : 40) : 0;
        out.push(bulletEntry(bullets_arr[i], afterDxa));
      }
    } else {
      // categorized
      const cats = eng.categories;
      const lastCatIdx = cats.length - 1;
      for (let ci = 0; ci < cats.length; ci++) {
        const cat = cats[ci];
        const isLastCat = ci === lastCatIdx;
        out.push(catLabel(cat.label));
        const lastBulIdx = cat.bullets.length - 1;
        for (let bi = 0; bi < cat.bullets.length; bi++) {
          const isLastBullet = bi === lastBulIdx;
          const afterDxa = isLastBullet
            ? (isLastCat ? (isLastEng ? 0 : 40) : 40)
            : 0;
          out.push(bulletEntry(cat.bullets[bi], afterDxa));
        }
      }
    }
  }
  return out;
}

// =============================================================================
// SUMMARY RENDERER — DO NOT MODIFY
// =============================================================================

function renderSummary(bullets_arr) {
  const lastIdx = bullets_arr.length - 1;
  return bullets_arr.map((entry, i) => {
    const afterDxa = i === lastIdx ? SUMMARY_AFTER : 0;
    if (typeof entry === 'string') return sumBullet(safe(entry), null, afterDxa);
    return sumBullet(safe(entry.text), entry.kw, afterDxa);
  });
}

// =============================================================================
// DOCUMENT ASSEMBLY — DO NOT MODIFY
// =============================================================================

function buildDocument() {
  const children = [

    // ── HEADER ─────────────────────────────────────────────────────────────
    ...documentHeader(NAME, ROLE_TITLE, CONTACT_LINE),

    // ── SUMMARY ────────────────────────────────────────────────────────────
    hdr('SUMMARY'),
    ...renderSummary(SUMMARY_BULLETS),

    // ── SKILLS ─────────────────────────────────────────────────────────────
    hdr('SKILLS'),
    ...skillsSection(SKILLS),

    // ── CONFIGURED EVIDENCE (conditional) ───────────────────────────────────
    ...(INCLUDE_EVIDENCE && EVIDENCE_ENTRIES.length > 0 ? [
      hdr(EVIDENCE_TITLE.toUpperCase()),
      ...EVIDENCE_ENTRIES.flatMap((f, i) =>
        findingBlock(f.title, f.context, f.bullets, i === EVIDENCE_ENTRIES.length - 1)
      ),
    ] : []),

    // ── EXPERIENCE ──────────────────────────────────────────────────────────
    hdr('EXPERIENCE'),
    ...renderExperience(EXPERIENCE),

    // ── CERTIFICATIONS (conditional) ────────────────────────────────────────
    ...(INCLUDE_CERTS && CERTS.length > 0 ? [
      hdr('CERTIFICATIONS'),
      certLine(CERTS),
    ] : []),

    // ── EDUCATION ───────────────────────────────────────────────────────────
    hdr('EDUCATION'),
    ...EDUCATION.map((e, i) => educationBlock(e.degree, e.institution, e.date, i === EDUCATION.length - 1)),

    // ── PROJECTS (conditional) ──────────────────────────────────────────────
    ...(INCLUDE_PROJECTS && PROJECTS.length > 0 ? [
      hdr('PROJECTS'),
      ...PROJECTS.flatMap((p, i) => projectBlock(p.name, p.bullets, i === PROJECTS.length - 1)),
    ] : []),

  ];

  return new Document({
    // ── NUMBERING CONFIG — BOTH REFERENCES REQUIRED ─────────────────────────
    // 'bullets'    → body bullets (Experience, Findings, Projects) — BODY_SIZE
    // 'sumBullets' → summary bullets — SUM_SIZE (= BODY_SIZE = 20 = 10pt)
    // Both resolve to the same size. Two configs exist so sumBullet() can
    // reference a distinct numbering ID without sharing body bullet formatting.
    numbering: {
      config: [
        {
          reference: 'bullets',
          levels: [{
            level: 0, format: LevelFormat.BULLET, text: '\u2022',
            alignment: AlignmentType.LEFT,
            style: {
              paragraph: { indent: { left: BULLET_LEFT, hanging: BULLET_HANG }, spacing: { line: LINE, lineRule: LINE_RULE } },
              run: { font: FONT, size: BODY_SIZE, color: BODY_COLOR }
            }
          }]
        },
        {
          reference: 'sumBullets',
          levels: [{
            level: 0, format: LevelFormat.BULLET, text: '\u2022',
            alignment: AlignmentType.LEFT,
            style: {
              paragraph: { indent: { left: BULLET_LEFT, hanging: BULLET_HANG }, spacing: { line: LINE, lineRule: LINE_RULE } },
              run: { font: FONT, size: SUM_SIZE, color: BODY_COLOR }
              //              SUM_SIZE = BODY_SIZE = 20 = 10pt — same as body
            }
          }]
        }
      ]
    },
    sections: [{
      properties: {
        page: {
          size: { width: PAGE_W, height: PAGE_H },
          margin: { top: MARGIN_T, right: MARGIN, bottom: MARGIN_B, left: MARGIN }
        }
      },
      children
    }]
  });
}

// =============================================================================
// MAIN — DO NOT MODIFY
// =============================================================================

function candidateFileStem(name) {
  return name
    .normalize('NFKD')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    || 'Candidate';
}

(async () => {
  const roleDirectoryArg = process.argv[2];
  if (!roleDirectoryArg) {
    throw new Error('Pass the role output directory as the only argument.');
  }

  const {
    loadCandidateConfig,
    resolveContainedPath,
  } = await import('../../lib/candidate-config.mjs');
  const config = loadCandidateConfig(process.cwd(), {
    artifact: 'docx',
    requireCv: true,
  });
  const roleDirectory = resolveContainedPath(
    config.paths.output_root,
    path.resolve(roleDirectoryArg),
    'Role output directory',
  );
  fs.mkdirSync(roleDirectory, { recursive: true });

  NAME = config.header.name;
  CONTACT_LINE = config.header.items.join(' · ');
  EVIDENCE_TITLE = config.evidence.title;
  INCLUDE_EVIDENCE = config.evidence.include && EVIDENCE_ENTRIES.length > 0;
  if (!ROLE_TITLE.trim()) {
    throw new Error('Set ROLE_TITLE from the exact requisition title before rendering.');
  }

  const doc = buildDocument();
  const buf = await Packer.toBuffer(doc);
  const filename = path.join(
    roleDirectory,
    `${candidateFileStem(config.contact.full_name)}-Resume.docx`,
  );
  fs.writeFileSync(filename, buf);
  console.log(`\nDone: ${filename}`);
  console.log(`Size: ${(buf.length / 1024).toFixed(1)} KB`);
})();
