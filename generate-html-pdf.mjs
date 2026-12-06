#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory, assertArtifactReady } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile, acquireMutationLock } from './lib/runtime-context.mjs';
/**
 * generate-html-pdf.mjs — Proper resume/cover-letter PDF generator
 * Parses resume.md with full layout control: right-aligned dates, two-column skills,
 * tight margins, zero markdown artifacts.
 *
 * Usage:
 *   node generate-html-pdf.mjs --all
 *   node generate-html-pdf.mjs <configured-output>/<company>/<role>
 */
import { createRendererSession } from './lib/renderer-session.mjs';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath, pathToFileURL } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

export function candidateFileStem(fullName) {
  const stem = fullName
    .normalize('NFKC')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '');
  if (!stem) throw new Error('candidate.full_name cannot produce a safe document filename.');
  return stem;
}

export function contactLine(config) {
  return [
    config.contact.email,
    config.contact.phone,
    ...config.contact.links.map(link => link.text),
  ].filter(Boolean).join(' · ');
}

function evidenceSectionMatches(section, config) {
  if (!config.evidence.include) return false;
  const title = config.evidence.title.toLowerCase();
  return title
    ? section === title || section.includes('notable') || section.includes('finding')
    : false;
}

function resumeSectionKey(section, config) {
  if (section.includes('summary')) return 'summary';
  if (evidenceSectionMatches(section, config)) return 'evidence';
  if (section.includes('experience')) return 'experience';
  if (section.includes('cve')) return 'cve';
  if (section.includes('cert')) return 'certifications';
  if (section.includes('project')) return 'projects';
  if (section.includes('skill')) return 'skills';
  if (section.includes('education')) return 'education';
  if (section.includes('professional')) return 'experience';
  return null;
}

// ═══════════════════════════════════════════════════
// MARKDOWN → STRUCTURED DATA PARSER
// ═══════════════════════════════════════════════════
export function parseResume(md, config, isContract = false) {
  const lines = md.split('\n');
  const resume = {
    name: '', role: '', roleLocation: '', contact: '', summary: '',
    summaryBullets: [],   // contract: 10-15 impact-first bullets instead of prose
    notableFindings: [], cveBullets: [], cveSummary: '',
    experience: [], skills: [],
    education: [], certifications: [], projects: [], // projects: [{name, bullets:[]}]
    evidenceTitle: config.evidence.title,
    sectionOrder: [],
    isContract,
  };
  let i = 0;
  let currentSection = '';
  let currentCompany = null;
  let currentCategory = null;

  while (i < lines.length) {
    const raw = lines[i];
    const line = raw.trim();

    // Skip empty lines and horizontal rules
    if (line === '' || line === '---') { i++; continue; }

    // H1 = Name
    if (line.startsWith('# ')) {
      resume.name = line.replace(/^# /, '').replace(/\*\*/g, '').trim();
      i++; continue;
    }

    // Role line (bold text — header area, before any section; may include | Location)
    if (line.startsWith('**') && line.endsWith('**') && !currentSection) {
      const raw = line.replace(/\*\*/g, '').trim();
      const parts = raw.split(/\s*\|\s*/);
      resume.role = parts[0];
      resume.roleLocation = parts[1] || '';
      i++; continue;
    }

    // Contact line (has · or @ before any section — location is first item)
    if ((line.includes('·') || line.includes('@')) && !currentSection && !line.startsWith('-') && !line.startsWith('#')) {
      resume.contact = line.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').trim();
      i++; continue;
    }

    // H2 = Section header
    if (line.startsWith('## ')) {
      currentSection = line.replace(/^## /, '').replace(/\*\*/g, '').trim().toLowerCase();
      const key = resumeSectionKey(currentSection, config);
      if (key && !resume.sectionOrder.includes(key)) resume.sectionOrder.push(key);
      currentCompany = null;
      currentCategory = null;
      i++; continue;
    }

    // H3 = Company/Institution header
    if (line.startsWith('### ')) {
      const h = line.replace(/^### /, '').replace(/\*\*/g, '').trim();
      const parts = h.split(/\s*\|\s*/);

      if (currentSection.includes('experience') || currentSection.includes('professional')) {
        currentCompany = { company: parts[0], location: parts[1] || '', title: '', dates: '', categories: [], bullets: [] };
        currentCategory = null;
        resume.experience.push(currentCompany);
      } else if (currentSection.includes('education')) {
        resume.education.push({ institution: parts[0], location: parts[1] || '', degree: '', dates: '' });
      } else if (currentSection.includes('project')) {
        const proj = { name: parts[0], bullets: [] };
        resume.projects.push(proj);
      }
      i++; continue;
    }

    // **Environment:** tools  (contract engagement environment line — bold prefix, plain values)
    // Must be checked BEFORE the generic bold-line handler to avoid being parsed as a category label.
    if (currentSection.includes('experience') && currentCompany &&
        /^\*\*Environment[:\s]/i.test(line)) {
      const envText = line
        .replace(/^\*\*Environment:\*\*\s*/i, '')
        .replace(/^\*\*Environment:\s+\*\*\s*/i, '')
        .replace(/^\*\*Environment\s*:\s*/i, '')
        .trim();
      currentCompany.envLine = envText;
      i++; continue;
    }

    // Italic line = role title / degree with dates
    // Supports both separators: "Title · Dates" and "Title | Dates"
    // Note: *Environment: tools* format is BANNED in contract resumes — the DOCX renderer
    // parses it as a title. Agents must use **Environment:** instead. Guard here just in case.
    if (line.startsWith('*') && !line.startsWith('**')) {
      const content = line.replace(/\*/g, '').trim();
      // Guard: do not treat an environment line written in italic format as a job title
      if (/^Environment:/i.test(content)) {
        if (currentSection.includes('experience') && currentCompany) {
          currentCompany.envLine = content.replace(/^Environment:\s*/i, '').trim();
        }
        i++; continue;
      }
      const parts = content.split(/\s*[·|]\s*/);

      if (currentSection.includes('experience') && currentCompany) {
        currentCompany.title = parts[0] || '';
        currentCompany.dates = parts[1] || '';
      } else if (currentSection.includes('education') && resume.education.length > 0) {
        const edu = resume.education[resume.education.length - 1];
        edu.degree = parts[0] || '';
        edu.dates = parts[1] || '';
      }
      i++; continue;
    }

    // Bold line = category label (within experience) OR project title (within projects)
    if (line.startsWith('**') && line.endsWith('**') && !line.startsWith('- ')) {
      const label = line.replace(/\*\*/g, '').trim();
      if (currentSection.includes('experience') && currentCompany) {
        currentCategory = { label, bullets: [] };
        currentCompany.categories.push(currentCategory);
      } else if (evidenceSectionMatches(currentSection, config)) {
        // Finding title with context
        const fParts = label.split(/\s*-\s*/);
        const finding = { title: '', context: '', bullets: [] };
        if (fParts.length >= 2) {
          finding.title = fParts.slice(0, -1).join(' - ');
          finding.context = fParts[fParts.length - 1];
        } else {
          finding.title = label;
        }
        resume.notableFindings.push(finding);
      } else if (currentSection.includes('project')) {
        // Bold project title (e.g. **AWSPorter - Attack Surface...**) — create new project entry
        resume.projects.push({ name: label, bullets: [] });
      }
      i++; continue;
    }

    // Finding title line (bold with context after dash, NOT a bullet)
    if (evidenceSectionMatches(currentSection, config) && line.startsWith('**') && !line.startsWith('- ')) {
      const clean = line.replace(/\*\*/g, '').trim();
      const fParts = clean.split(/\s*-\s*/);
      const finding = { title: '', context: '', bullets: [] };
      if (fParts.length >= 2) {
        finding.title = fParts.slice(0, -1).join(' - ');
        finding.context = fParts[fParts.length - 1];
      } else {
        finding.title = clean;
      }
      resume.notableFindings.push(finding);
      i++; continue;
    }

    // Bullets
    if (line.startsWith('- ') || line.startsWith('• ')) {
      const bulletText = line.replace(/^[-•]\s+/, '').trim();

      if (currentSection.includes('summary')) {
        resume.summaryBullets.push(bulletText);
      } else if (evidenceSectionMatches(currentSection, config)) {
        if (resume.notableFindings.length > 0) {
          resume.notableFindings[resume.notableFindings.length - 1].bullets.push(bulletText);
        }
      } else if (currentSection.includes('experience') && currentCompany) {
        if (currentCategory) {
          currentCategory.bullets.push(bulletText);
        } else {
          currentCompany.bullets.push(bulletText);
        }
      } else if (currentSection.includes('cve')) {
        resume.cveBullets.push(bulletText);
      } else if (currentSection.includes('cert')) {
        resume.certifications.push(bulletText);
      } else if (currentSection.includes('project')) {
        // Push to current project's bullets array; fall back to flat push if no project header present
        if (resume.projects.length > 0 && typeof resume.projects[resume.projects.length - 1] === 'object') {
          resume.projects[resume.projects.length - 1].bullets.push(bulletText);
        } else {
          resume.projects.push({ name: '', bullets: [bulletText] });
        }
      }
      i++; continue;
    }

    // Skills grid line: "Category: items | Category: items"
    if (currentSection.includes('skill') && line.includes(':') && line.includes('|')) {
      const pairs = line.split('|').map(s => s.trim()).filter(Boolean);
      const row = pairs.map(p => {
        const [label, ...vals] = p.split(':');
        return { label: label.trim(), value: vals.join(':').trim() };
      });
      resume.skills.push(row);
      i++; continue;
    }

    // Single skill line
    if (currentSection.includes('skill') && line.includes(':')) {
      const [label, ...vals] = line.split(':');
      resume.skills.push([{ label: label.trim(), value: vals.join(':').trim() }]);
      i++; continue;
    }

    // CVE portfolio prose intro line
    if (currentSection.includes('cve') && line && !line.startsWith('#') && !line.startsWith('-') && !line.startsWith('•')) {
      resume.cveSummary += (resume.cveSummary ? ' ' : '') + line;
      i++; continue;
    }

    // Summary text — prose (FT) or bullet list (contract)
    if (currentSection.includes('summary') && line) {
      if (line.startsWith('- ') || line.startsWith('• ')) {
        // Contract: summary is 10-15 impact-first bullets
        resume.summaryBullets.push(line.replace(/^[-•]\s+/, '').trim());
      } else if (!line.startsWith('#') && !line.startsWith('|')) {
        // FT: prose paragraph
        resume.summary += (resume.summary ? ' ' : '') + line;
      }
      i++; continue;
    }

    i++;
  }

  resume.name = config.header.name;
  resume.roleLocation = config.header.location;
  resume.contact = contactLine(config);
  return resume;
}

// ═══════════════════════════════════════════════════
// STRUCTURED DATA → HTML
// ═══════════════════════════════════════════════════
// Global helpers — used by both resume and cover letter renderers
const esc = s => s.replace(/</g, '&lt;').replace(/>/g, '&gt;');
const mdToHtml = s => {
  let r = s;
  r = r.replace(/\*\*\*([^*]+)\*\*\*/g, '<strong><em>$1</em></strong>'); // ***bold-italic***
  r = r.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');   // **bold**
  r = r.replace(/\*([^*]+)\*/g, '<em>$1</em>');                // *italic*
  r = r.replace(/`([^`]+)`/g, '$1');                            // `code` → plain text (no code tags in resume)
  r = r.replace(/~~([^~]+)~~/g, '$1');                          // ~~strikethrough~~ → plain
  r = r.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');               // [link](url) → just text
  r = r.replace(/^#{1,6}\s+/gm, '');                           // # headers → strip markers
  r = r.replace(/^---$/gm, '');                                // --- horizontal rules
  r = r.replace(/^\|.*\|$/gm, '');                             // |table|rows| → strip
  r = r.replace(/^>\s+/gm, '');                                // > blockquotes → strip
  return r;
};

export function resumeToHtml(resume) {
  let html = '';
  const sections = new Map();
  const saveSection = key => { sections.set(key, html); html = ''; };

  // Header
  html += `<div class="header">`;
  html += `<div class="name">${esc(resume.name)}</div>`;
  // Role title — includes location after pipe separator when present
  if (resume.role) {
    const roleHtml = resume.roleLocation
      ? `${esc(resume.role)} <span class="role-sep">|</span> ${esc(resume.roleLocation)}`
      : esc(resume.role);
    html += `<div class="role-title">${roleHtml}</div>`;
  }
  // Contact line — tiny middle-dot separators
  const contactParts = resume.contact.split('·').map(s => s.trim()).filter(Boolean);
  html += `<div class="contact">${contactParts.join(' <span class="sep">·</span> ')}</div>`;
  html += `</div>`;

  const header = html;
  html = '';

  // Summary — prose (FT) or bullet list (contract)
  if (resume.summaryBullets.length > 0) {
    // Contract: 10-15 impact-first bullets
    html += `<div class="section-header" style="margin-top:2pt;">SUMMARY</div>`;
    html += `<ul class="summary-bullets">`;
    for (const b of resume.summaryBullets) {
      html += `<li>${mdToHtml(esc(b))}</li>`;
    }
    html += `</ul>`;
  } else if (resume.summary) {
    // FT: prose paragraph
    html += `<div class="section-header" style="margin-top:2pt;">SUMMARY</div>`;
    html += `<div class="summary">${mdToHtml(esc(resume.summary))}</div>`;
  }
  saveSection('summary');

  // Configured evidence section
  if (resume.notableFindings.length > 0) {
    html += `<div class="section-header">${esc(resume.evidenceTitle)}</div>`;
    for (const f of resume.notableFindings) {
      html += `<div class="finding-row"><span class="finding-title">${mdToHtml(esc(f.title))}</span><span class="finding-context">${esc(f.context)}</span></div>`;
      html += `<ul class="finding-bullets">`;
      for (const b of f.bullets) {
        html += `<li>${mdToHtml(esc(b))}</li>`;
      }
      html += `</ul>`;
    }
  }
  saveSection('evidence');

  // CVE Portfolio
  if (resume.cveBullets.length > 0) {
    html += `<div class="section-header">CVE PORTFOLIO</div>`;
    if (resume.cveSummary) {
      html += `<div class="summary">${mdToHtml(esc(resume.cveSummary))}</div>`;
    }
    html += `<ul>`;
    for (const b of resume.cveBullets) {
      html += `<li>${mdToHtml(esc(b))}</li>`;
    }
    html += `</ul>`;
  }
  saveSection('cve');

  // Experience
  if (resume.experience.length > 0) {
    html += `<div class="section-header">PROFESSIONAL EXPERIENCE</div>`;
    for (const exp of resume.experience) {
      html += `<div class="exp-row"><span class="exp-company">${esc(exp.company)}</span><span class="exp-right">${esc(exp.location)}</span></div>`;
      html += `<div class="exp-row"><span class="exp-title">${esc(exp.title)}</span><span class="exp-right">${esc(exp.dates)}</span></div>`;

      // Contract: Environment line before bullets
      if (exp.envLine) {
        html += `<div class="env-line"><span class="env-prefix">Environment:</span> ${esc(exp.envLine)}</div>`;
      }

      if (exp.categories.length > 0) {
        for (const cat of exp.categories) {
          html += `<div class="cat-label">${mdToHtml(esc(cat.label))}</div>`;
          html += `<ul>`;
          for (const b of cat.bullets) {
            html += `<li>${mdToHtml(esc(b))}</li>`;
          }
          html += `</ul>`;
        }
      }
      if (exp.bullets.length > 0) {
        html += `<ul>`;
        for (const b of exp.bullets) {
          html += `<li>${mdToHtml(esc(b))}</li>`;
        }
        html += `</ul>`;
      }
    }
  }
  saveSection('experience');

  // Skills
  if (resume.skills.length > 0) {
    html += `<div class="section-header">SKILLS</div>`;
    html += `<table class="skills-grid">`;
    for (const row of resume.skills) {
      html += `<tr>`;
      for (const cell of row) {
        html += `<td><strong>${esc(cell.label)}:</strong> ${mdToHtml(esc(cell.value))}</td>`;
      }
      if (row.length === 1) html += `<td></td>`;
      html += `</tr>`;
    }
    html += `</table>`;
  }
  saveSection('skills');

  // Education
  if (resume.education.length > 0) {
    html += `<div class="section-header">EDUCATION</div>`;
    for (const edu of resume.education) {
      html += `<div class="exp-row"><span class="exp-company">${esc(edu.institution)}</span><span class="exp-right">${esc(edu.location)}</span></div>`;
      html += `<div class="exp-row"><span class="exp-title">${esc(edu.degree)}</span><span class="exp-right">${esc(edu.dates)}</span></div>`;
    }
  }
  saveSection('education');

  // Certifications
  if (resume.certifications.length > 0) {
    html += `<div class="section-header">CERTIFICATIONS</div>`;
    html += `<ul class="certs">`;
    for (const c of resume.certifications) {
      html += `<li>${mdToHtml(esc(c))}</li>`;
    }
    html += `</ul>`;
  }
  saveSection('certifications');

  // Projects
  if (resume.projects.length > 0) {
    html += `<div class="section-header">PROJECTS</div>`;
    for (const proj of resume.projects) {
      if (proj.name) {
        html += `<div class="exp-row"><span class="exp-company">${esc(proj.name)}</span></div>`;
      }
      if (proj.bullets.length > 0) {
        html += `<ul class="bullets">`;
        for (const b of proj.bullets) {
          html += `<li>${mdToHtml(esc(b))}</li>`;
        }
        html += `</ul>`;
      }
    }
  }
  saveSection('projects');

  const legacyOrder = ['summary', 'evidence', 'cve', 'experience', 'skills', 'education', 'certifications', 'projects'];
  const order = resume.isContract
    ? ['summary', 'skills', 'evidence', 'cve', 'experience', 'education', 'certifications', 'projects']
    : Array.isArray(resume.sectionOrder) ? resume.sectionOrder : legacyOrder;
  return header + [...new Set([...order, ...legacyOrder])].map(key => sections.get(key) || '').join('');
}

// ═══════════════════════════════════════════════════
// CSS
// ═══════════════════════════════════════════════════
// CSS derived from resume-layout skill constants (Tier B = 9.5pt)
// PAGE: 8.5"x11" | MARGIN: 0.6in L/R, 0.40in T, 0.30in B
// FONT: Calibri | BODY: 9.5pt #111 | LINE: 1.26x
// NAME: 14pt bold #1A1A1A | TITLE: 9pt #555 | CONTACT: 8pt #606060
// SECTION: 10.5pt bold #131A22 + border #C2541A size:3
// COMPANY: 10pt bold #111 | META: 9.5pt italic #444
// LABEL: 9.5pt bold-italic #333 | EXP_SPLIT: 74/26
// BULLET_INDENT: 0.25in (360 DXA)
const CSS = `
* { margin: 0; padding: 0; box-sizing: border-box; }
body {
  font-family: Calibri, 'Segoe UI', Arial, sans-serif;
  font-size: 9.5pt;
  line-height: 1.4;
  color: #111111;
}

/* ── Header ─────────────────────────────── */
.header { text-align: center; margin-bottom: 0; }
.name {
  font-size: 14pt; font-weight: bold; text-transform: uppercase;
  color: #1A1A1A; letter-spacing: 0.3pt; margin-bottom: 2pt;
}
.role-title { font-size: 9pt; color: #555555; margin-bottom: 2pt; }
.contact { font-size: 8pt; color: #606060; margin-bottom: 2pt; letter-spacing: 0.2pt; }
.contact .sep { font-size: 8pt; vertical-align: middle; color: #888888; }
.role-title .role-sep { color: #888888; font-weight: normal; margin: 0 3pt; }

/* ── Section headers ────────────────────── */
.section-header {
  break-after: avoid;
  page-break-after: avoid;
  font-size: 11.5pt; font-weight: bold; text-transform: uppercase;
  color: #131A22;
  border-bottom: 1px solid #C2541A;
  padding-bottom: 1pt;
  margin-top: 5pt; margin-bottom: 2pt;
  letter-spacing: 0.5pt;
}

/* ── Summary ────────────────────────────── */
.summary { font-size: 9.5pt; text-align: justify; margin-bottom: 0pt; line-height: 1.4; }
/* Contract: summary bullet list — 10pt, tighter than experience bullets */
.summary-bullets { padding-left: 0.22in; margin: 0pt 0 2pt 0; }
.summary-bullets li { font-size: 10pt; text-align: left; margin-bottom: 0.5pt; line-height: 1.35; }

/* ── Notable Findings ───────────────────── */
.finding-row {
  display: flex; justify-content: space-between; align-items: baseline;
  margin-top: 1.5pt;
}
.finding-title { font-weight: bold; font-size: 9.5pt; color: #111111; }
.finding-context { font-style: italic; font-size: 8.5pt; color: #555555; text-align: right; }
.finding-bullets { padding-left: 0.25in; margin: 0.5pt 0 2pt 0; }
.finding-bullets li { font-size: 9.5pt; text-align: justify; margin-bottom: 0pt; line-height: 1.4; }

/* ── Environment line (contract) ────────── */
.env-line { font-size: 9.5pt; font-style: italic; color: #555555; padding-left: 4pt; margin: 1pt 0 1.5pt 0; line-height: 1.3; }
.env-prefix { font-weight: bold; font-style: normal; color: #333333; }

/* ── Experience ─────────────────────────── */
.exp-row {
  display: flex; justify-content: space-between; align-items: baseline;
}
.exp-company { font-weight: bold; font-size: 10pt; color: #111111; flex: 0.74; }
.exp-title { font-style: italic; font-size: 9.5pt; color: #444444; flex: 0.74; }
.exp-right { font-size: 9.5pt; color: #444444; text-align: right; flex: 0.26; white-space: nowrap; }
.cat-label {
  font-weight: bold; font-style: italic; font-size: 9.5pt;
  color: #333333;
  margin-top: 3pt; margin-bottom: 1pt; padding-left: 1pt;
}
ul { padding-left: 0.25in; margin: 0pt 0 0pt 0; }
li {
  text-align: justify; margin-bottom: 0pt;
  font-size: 9.5pt; line-height: 1.4;
  orphans: 3; widows: 3;
}

/* ── Skills grid (50/50 two-column) ─────── */
.skills-grid { width: 100%; border-collapse: collapse; margin: 0pt 0; }
.skills-grid td {
  width: 50%; vertical-align: top;
  padding: 0.5pt 3pt; font-size: 9.5pt; line-height: 1.4;
}
.skills-grid strong { color: #333333; }

/* ── Education ──────────────────────────── */
/* Reuses .exp-row, .exp-company, .exp-title, .exp-right */

/* ── Certifications ─────────────────────── */
.certs { padding-left: 0.25in; }
.certs li { font-size: 9.5pt; margin-bottom: 0pt; line-height: 1.4; }

strong { font-weight: bold; }
`;

// ═══════════════════════════════════════════════════
// COVER LETTER → HTML
// ═══════════════════════════════════════════════════
export function coverLetterToHtml(md, config) {
  const lines = md.split('\n');
  let name = '', role = '', roleLocation = '', contact = '', date = '';
  const addressBlock = [];
  let salutation = '';
  const bodyParagraphs = [];
  let currentPara = '';
  let phase = 'header'; // header → date → address → salutation → body

  for (const line of lines) {
    const t = line.trim();

    // Skip horizontal rules
    if (t === '---') continue;

    // Empty line = paragraph break in body mode
    if (t === '') {
      if (phase === 'body' && currentPara.trim()) {
        bodyParagraphs.push(currentPara.trim());
        currentPara = '';
      }
      continue;
    }

    // H1 = Name
    if (t.startsWith('# ')) { name = t.replace(/^# /, '').replace(/\*\*/g, ''); continue; }

    // Header phase: role + contact
    // Role title line: plain text or bold, no @ or · — appears before contact line
    // Contact line: contains · and @ (location · email · phone · linkedin · portfolio)
    if (phase === 'header') {
      if (t.includes('·') || t.includes('@')) {
        contact = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1');
        phase = 'date';
        continue;
      }
      // Plain text role title — may include | Location
      if (t && !t.startsWith('#') && !t.startsWith('-')) {
        const rawRole = t.replace(/\*\*/g, '').trim();
        // Skip if this is just the name repeated (some CL writers add name twice)
        if (name && rawRole.toLowerCase() === name.toLowerCase()) continue;
        const roleParts = rawRole.split(/\s*\|\s*/);
        role = roleParts[0];
        roleLocation = roleParts[1] || '';
        continue;
      }
      continue;
    }

    // Date phase
    if (phase === 'date') {
      if (t.includes('·') && t.includes('@') && !contact) { contact = t.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1'); continue; }
      if (t.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|Jun|Jul|Aug|Sep|Oct|Nov|Dec)/i)) {
        date = t; phase = 'address'; continue;
      }
      continue;
    }

    // Address block phase
    if (phase === 'address') {
      if (t.startsWith('Dear ')) { salutation = t; phase = 'body'; continue; }
      addressBlock.push(t);
      continue;
    }

    // Body phase
    if (phase === 'body') {
      const plain = t.replace(/\*\*/g, '').trim();
      const isConfiguredName = plain.toLocaleLowerCase()
        === config.contact.full_name.toLocaleLowerCase();
      const isSignatureName = t.startsWith('**')
        && t.endsWith('**')
        && (bodyParagraphs.length > 0 || currentPara.trim());
      const isSignatureContact = t.includes('@')
        && (bodyParagraphs.length > 0 || currentPara.trim());
      if (isConfiguredName || isSignatureName || isSignatureContact) {
        phase = 'signature';
        continue;
      }
      currentPara += (currentPara ? ' ' : '') + t.replace(/\*\*/g, '');
    }
  }
  if (currentPara.trim()) bodyParagraphs.push(currentPara.trim());

  let html = '';

  // Header — same style as resume
  name = config.header.name;
  contact = contactLine(config);
  if (role) roleLocation = config.header.location;

  html += `<div class="header">`;
  html += `<div class="name">${esc(name.toUpperCase())}</div>`;
  if (role) {
    const clRoleHtml = roleLocation
      ? `${esc(role)} <span class="role-sep">|</span> ${esc(roleLocation)}`
      : esc(role);
    html += `<div class="role-title">${clRoleHtml}</div>`;
  }
  if (contact) html += `<div class="contact" style="padding-bottom:3pt;margin-bottom:18pt;">${esc(contact).split('·').join(' <span class="sep">·</span> ')}</div>`;
  html += `</div>`;

  // Date
  if (date) html += `<div style="font-size:9.5pt;color:#555555;margin-bottom:18pt;">${esc(date)}</div>`;

  // Address block
  for (let i = 0; i < addressBlock.length; i++) {
    const mb = (i === addressBlock.length - 1) ? '18pt' : '0pt';
    html += `<div style="font-size:9.5pt;color:#111111;margin-bottom:${mb};">${esc(addressBlock[i])}</div>`;
  }

  // Salutation
  if (salutation) html += `<div style="font-size:9.5pt;color:#111111;margin-bottom:18pt;">${esc(salutation)}</div>`;

  // Body paragraphs
  for (const p of bodyParagraphs) {
    if (p.length < 10) continue;
    html += `<p style="font-size:9.5pt;text-align:justify;margin-bottom:18pt;line-height:1.45;">${mdToHtml(esc(p))}</p>`;
  }

  // Signature — bold name, full contact below (email · phone · portfolio)
  html += `<div style="margin-top:8pt;"><strong style="font-size:9.5pt;">${esc(config.contact.full_name)}</strong></div>`;
  html += `<div style="font-size:9.5pt;color:#111111;">${esc(contactLine(config)).split(' · ').join(' <span style="font-size:9.5pt;">•</span> ')}</div>`;

  return html;
}

// ═══════════════════════════════════════════════════
// GENERATE PDF
// ═══════════════════════════════════════════════════
async function generatePdf(htmlContent, outPath, config, rendererSession) {
  const fullHtml = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${htmlContent}</body></html>`;
  const tmpHtml = resolveContainedPath(
    config.paths.output_root,
    path.join(config.paths.output_root, `.${randomUUID()}.html`),
    'Temporary PDF HTML',
  );

  let tempCreated = false;
  try {
    const descriptor = fs.openSync(tmpHtml, 'wx', 0o600);
    tempCreated = true;
    try { fs.writeFileSync(descriptor, fullHtml); }
    finally { fs.closeSync(descriptor); }
    await rendererSession.withPage(config, async page => {
    await page.goto(pathToFileURL(tmpHtml).href, { waitUntil: 'load' });
    await page.pdf({
      path: outPath,
      format: 'Letter',
      margin: { top: '0.40in', bottom: '0.30in', left: '0.6in', right: '0.6in' },
      printBackground: true,
    });
    });
  } finally {
    if (tempCreated && fs.existsSync(tmpHtml)) fs.unlinkSync(tmpHtml);
  }
  console.log('  ' + path.basename(outPath));
}

// ═══════════════════════════════════════════════════
// PROCESS ONE DIRECTORY
// ═══════════════════════════════════════════════════
export async function generatePdfForDirectory(dir, config, {lockToken, rendererSession} = {}) {
  assertArtifactReady(config, 'pdf');
  const ownsRenderer = !rendererSession;
  rendererSession ??= createRendererSession(config.root);
  rendererSession.assertConfig(config);
  const mutation = acquireMutationLock(config.root,{lockToken});
  try {
  assertCandidateMasterReady(config);
  dir = assertCandidateArtifactDirectory(config, dir);
  if (config.artifacts.pdf !== true) {
    throw new Error('Artifact pdf is disabled in config/documents.yml.');
  }
  const safeDir = resolveContainedPath(
    config.paths.output_root,
    dir,
    'Role output directory',
  );
  if (!fs.existsSync(safeDir) || !fs.statSync(safeDir).isDirectory()) {
    throw new Error(`Role output directory does not exist: ${safeDir}`);
  }

  const fileStem = candidateFileStem(config.contact.full_name);
  dir = safeDir;
  const company = path.basename(path.dirname(dir));
  const role = path.basename(dir);
  // Detect contract from [C] prefix on the role directory (new convention: Company/[C] Role)
  const isContract = config.role_type === "CONTRACT" || (!config.role_type && /^\[C\](?:\s|$)/i.test(role));
  console.log(`${company}/${role}: [${isContract ? 'CONTRACT' : 'FT'}]`);

  const resumePath = path.join(dir, 'resume.md');
  const coverPath = path.join(dir, 'cover-letter.md');
  const generated = [];

  // Resume
  if (fs.existsSync(resumePath)) {
    const md = fs.readFileSync(resumePath, 'utf-8');
    const resume = parseResume(md, config, isContract);
    const html = resumeToHtml(resume);
    // Save rendered HTML alongside PDF so verify-visual can do content integrity checks
    const fullHtmlForSave = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`;
    fs.writeFileSync(path.join(dir, 'resume-rendered.html'), fullHtmlForSave);
    const resumePdf = path.join(dir, `${fileStem}-Resume.pdf`);
    await generatePdf(html, resumePdf, config, rendererSession);
    generated.push(resumePdf);
  }

  // Cover Letter
  if (fs.existsSync(coverPath)) {
    if (!config.artifacts.cover_letter) {
      console.log('  Cover letter PDF skipped: artifacts.cover_letter is disabled.');
    } else {
      const md = fs.readFileSync(coverPath, 'utf-8');
      const html = coverLetterToHtml(md, config);
      const coverPdf = path.join(dir, `${fileStem}-Cover-Letter.pdf`);
      await generatePdf(html, coverPdf, config, rendererSession);
      generated.push(coverPdf);
    }
  }

  if (generated.length > 0) {
    fs.mkdirSync(config.paths.staging_root, { recursive: true });
    const stagingSlot = resolveContainedPath(
      config.paths.staging_root,
      path.join(config.paths.staging_root, `${company} - ${role}`),
      'Staging directory',
    );
    fs.mkdirSync(stagingSlot, { recursive: true });
    for (const artifact of generated) {
      fs.copyFileSync(artifact, path.join(stagingSlot, path.basename(artifact)));
    }
    console.log(`  → ${path.relative(config.root, stagingSlot)}`);
  }

  return generated;
  } finally {
    try { if (ownsRenderer) await rendererSession.close(); }
    finally { mutation.release(); }
  }
}

// ═══════════════════════════════════════════════════
// MAIN
// ═══════════════════════════════════════════════════
function roleDirectories(config) {
  if (!fs.existsSync(config.paths.output_root)) return [];
  const dirs = [];
  for (const company of fs.readdirSync(config.paths.output_root, { withFileTypes: true })) {
    if (!company.isDirectory()) continue;
    const companyDir = path.join(config.paths.output_root, company.name);
    if (path.resolve(companyDir) === path.resolve(config.paths.staging_root)) continue;
    for (const role of fs.readdirSync(companyDir, { withFileTypes: true })) {
      if (role.isDirectory()) dirs.push(path.join(companyDir, role.name));
    }
  }
  return dirs;
}

async function main() {
  lockRuntime(RUNTIME);
  const config = loadCandidateConfig(PROJECT_ROOT, {
    artifact: 'pdf',
    requireCv: true,
  });
  const args = RUNTIME.args;
  if (args[0] === '--all') {
    for (const dir of roleDirectories(config)) await generatePdfForDirectory(dir, config);
  } else if (args[0]) {
    const target = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, args[0]),
      'Role output directory',
    );
    // Guard: reject file paths — must receive a directory, not resume.md
    if (fs.existsSync(target) && fs.statSync(target).isFile()) {
      console.error(`ERROR: Pass a DIRECTORY path, not a file path.`);
      console.error(`  Got:  ${args[0]}`);
      console.error(`  Use:  node generate-html-pdf.mjs "${path.dirname(args[0])}"`);
      process.exit(1);
    }
    await generatePdfForDirectory(target, config);
  } else {
    console.log('Usage: node generate-html-pdf.mjs --all | <dir>');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
