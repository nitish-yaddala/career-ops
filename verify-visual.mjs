#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * verify-visual.mjs — Rendering-level verification
 * Catches issues that would cause the PDF to render incorrectly,
 * even if the content passes verify-resume.mjs checks.
 *
 * Usage:
 *   node verify-visual.mjs <dir>
 *   node verify-visual.mjs --all
 */
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';
import { createRendererSession } from './lib/renderer-session.mjs';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';
import { listRoleDirectories } from './verify-resume.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

let totalFails = 0;
let totalPasses = 0;

export function parsePdfPageCountText(text) {
  const counts = [];
  for (const match of text.matchAll(/\d+\s+\d+\s+obj([\s\S]*?)endobj/g)) {
    const body = match[1];
    if (!/\/Type\s*\/Pages\b/.test(body)) continue;
    const count = body.match(/\/Count\s+(\d+)/);
    if (count) counts.push(Number.parseInt(count[1], 10));
  }
  if (counts.length > 0) return Math.max(...counts);

  const fallbackCounts = [...text.matchAll(/\/Count\s+(\d+)/g)]
    .map(match => Number.parseInt(match[1], 10));
  return fallbackCounts.length > 0 ? Math.max(...fallbackCounts) : -1;
}

export function getPageCount(pdfPath) {
  // pdfinfo reports the exact page count, including documents above four pages.
  try {
    const info = execFileSync('pdfinfo', [pdfPath], {
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const match = info.match(/^Pages:\s*(\d+)/m);
    if (match) return Number.parseInt(match[1], 10);
  } catch {
    // Fall back to the PDF page-tree count stored in the local file.
  }
  return parsePdfPageCountText(fs.readFileSync(pdfPath).toString('latin1'));
}

export function pageCountIssue(pages, isContract) {
  if (pages < 1) return 'Resume PDF page count could not be determined exactly';
  if (isContract) {
    if (pages < 3) return `Contract resume PDF is ${pages} page(s) — contract target is 3–6 pages; expand bullet depth and engagement coverage`;
    if (pages > 6) return `Contract resume PDF is ${pages} pages — max 6 for contract; apply Content Triage`;
    return '';
  }
  if (pages > 2) return `Resume PDF is ${pages} pages (max 2 for full-time) — needs content triage`;
  return '';
}

export async function verifyVisualDirectory(dir, config, { rendererSession } = {}) {
  const ownsRenderer = !rendererSession;
  rendererSession ??= createRendererSession(config.root);
  rendererSession.assertConfig(config);
  try {
  assertCandidateMasterReady(config);
  dir = assertCandidateArtifactDirectory(config, dir);
  if (config.artifacts.pdf !== true) {
    throw new Error('Artifact pdf is disabled in config/documents.yml.');
  }
  const company = path.basename(path.dirname(dir));
  const role = path.basename(dir);
  const label = `${company}/${role}`;
  const fails = [];
  const passes = [];

  const resumePath = path.join(dir, 'resume.md');
  if (!fs.existsSync(resumePath)) fails.push('resume.md NOT FOUND');
  const clPath = path.join(dir, 'cover-letter.md');

  if (fs.existsSync(resumePath)) {
    const lines = fs.readFileSync(resumePath, 'utf-8').split('\n');

    // === CONFIGURED EVIDENCE FORMAT ===
    const evidenceTitle = config.evidence.title;
    let inFindings = false;
    let findingCount = 0;
    let findingHasBullets = true;
    let lastWasFindingTitle = false;

    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (
        evidenceTitle
        && t.toLocaleLowerCase() === `## ${evidenceTitle}`.toLocaleLowerCase()
      ) {
        inFindings = true;
        continue;
      }
      if (t.startsWith('## ') && inFindings) { inFindings = false; continue; }
      if (!inFindings) continue;
      if (t === '' || t === '---') { lastWasFindingTitle = false; continue; }

      // Finding title line
      if (t.startsWith('**') && !t.startsWith('- ')) {
        findingCount++;
        // Must have - separator (not ;)
        if (t.includes(' ; ') && !t.includes(' - ')) {
          fails.push(`Finding ${findingCount}: uses ; separator instead of - : "${t.substring(0, 60)}"`);
        }
        // Context must be SHORT (just company name, not a description)
        const contextMatch = t.match(/\*\* - (.+)$/);
        if (contextMatch) {
          const ctx = contextMatch[1];
          if (ctx.length > 40) {
            fails.push(`Finding ${findingCount}: context too verbose (${ctx.length} chars): "${ctx.substring(0, 50)}"`);
          }
        }
        // Must be bold format
        if (!t.match(/^\*\*[^*]+\*\*/)) {
          fails.push(`Finding ${findingCount}: title not properly bolded: "${t.substring(0, 60)}"`);
        }
        lastWasFindingTitle = true;
        continue;
      }

      // Line after finding title should be a bullet
      if (lastWasFindingTitle && !t.startsWith('- ')) {
        fails.push(`Finding ${findingCount}: prose after title instead of bullets (line ${i+1}): "${t.substring(0, 50)}"`);
        findingHasBullets = false;
      }
      lastWasFindingTitle = false;
    }
    const evidenceHeadingPresent = evidenceTitle && lines.some(
      line => line.trim().toLocaleLowerCase() === `## ${evidenceTitle}`.toLocaleLowerCase(),
    );
    if (config.evidence.include && !evidenceHeadingPresent) {
      fails.push(`Configured evidence section "## ${evidenceTitle}" is missing`);
    } else if (findingCount === 0 && evidenceHeadingPresent) {
      fails.push(`${evidenceTitle} section exists but no entries were detected`);
    } else if (findingCount > 0) {
      passes.push(`${evidenceTitle}: ${findingCount} entries with proper format`);
    }

    // === EDUCATION FORMAT ===
    let inEdu = false;
    let hasEduH3 = false;
    let hasEduDates = false;
    let hasEduLocation = false;

    for (const l of lines) {
      const t = l.trim();
      if (t === '## Education') { inEdu = true; continue; }
      if (inEdu && t.startsWith('## ')) { inEdu = false; continue; }
      if (!inEdu) continue;

      if (t.startsWith('### ')) hasEduH3 = true;
      if (t.match(/\b(20\d{2})\b/) && !t.startsWith('##')) hasEduDates = true;
      if (t.startsWith('### ') && t.includes('|')) hasEduLocation = true;
      // Check for ; separator instead of proper format
      if (t.match(/^[A-Z].*;\s*(Master|Bachelor)/)) {
        fails.push(`Education: single-line format with ; separator (parser needs ### + *degree*): "${t.substring(0, 60)}"`);
      }
    }
    if (!hasEduH3 && lines.some(l => l.trim() === '## Education')) {
      fails.push('Education: missing ### institution headers (will not render as two-column)');
    } else if (hasEduH3) {
      passes.push('Education: proper ### format');
    }
    if (hasEduDates) fails.push('Education: has dates (banned)');
    if (hasEduLocation) fails.push('Education: has location (banned)');

    // === CERTIFICATIONS FORMAT ===
    let inCerts = false;
    let hasCertBullets = false;
    let hasCertInline = false;

    for (const l of lines) {
      const t = l.trim();
      if (t === '## Certifications') { inCerts = true; continue; }
      if (inCerts && t.startsWith('## ')) { inCerts = false; continue; }
      if (!inCerts) continue;

      if (t.startsWith('- ')) hasCertBullets = true;
      if (!t.startsWith('- ') && (t.includes('|') || t.includes(';'))) hasCertInline = true;
    }
    if (hasCertInline) fails.push('Certifications: inline format with | or ; (parser needs bullet list)');
    if (hasCertBullets) passes.push('Certifications: proper bullet format');
    if (!hasCertBullets && !hasCertInline && lines.some(l => l.trim() === '## Certifications')) {
      fails.push('Certifications: section exists but no bullet items found');
    }

    // === EXPERIENCE DATE FORMAT ===
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t.startsWith('*') && t.endsWith('*') && !t.startsWith('**')) {
        // Role title line — check date separator
        if (t.includes('Present') && !t.includes(' - Present')) {
          fails.push(`Experience date wrong format (line ${i+1}): "${t.substring(0, 60)}"`);
        }
        // Title-date separator should be · not -
        const inner = t.replace(/^\*+|\*+$/g, '');
        if (inner.includes('202') && !inner.includes(' · ') && !inner.includes(' | ')) {
          fails.push(`Experience title/date separator missing (line ${i+1}): "${t.substring(0, 60)}"`);
        }
      }
    }
    passes.push('Experience dates checked');

    // === SKILLS TWO-COLUMN ===
    let inSkills = false;
    let hasGrid = false;
    let hasBoldInSkills = false;
    let hasBacktickInSkills = false;

    for (const l of lines) {
      const t = l.trim();
      if (t.match(/^## Skills$/i) || t.match(/^## SKILLS$/)) { inSkills = true; continue; }
      if (inSkills && t.startsWith('## ')) { inSkills = false; continue; }
      if (!inSkills) continue;

      if (t.includes(':') && t.includes('|') && !t.includes('|---')) {
          hasGrid = true;
          // Check if ALL categories are crammed on one line (3+ pipes = wrong)
          const pipeCount = (t.match(/\|/g) || []).length;
          if (pipeCount >= 3) {
            fails.push('Skills: all categories on one line (' + pipeCount + ' pipes). Must be 2 categories per line on separate lines.');
          }
        }
      if (t.includes('**')) hasBoldInSkills = true;
      if (t.includes('`')) hasBacktickInSkills = true;
    }
    if (!hasGrid) fails.push('Skills: not in two-column grid format');
    else passes.push('Skills: two-column grid');
    if (hasBoldInSkills) fails.push('Skills: has bold ** (banned in skills)');
    if (hasBacktickInSkills) fails.push('Skills: has backticks (banned)');

    // === RAW MARKDOWN IN CONTENT ===
    let inContent = false;
    for (let i = 0; i < lines.length; i++) {
      const t = lines[i].trim();
      if (t.startsWith('## ')) { inContent = true; continue; }
      if (!inContent) continue;
      if (t.startsWith('## ') || t.startsWith('### ') || t === '---' || t === '') continue;
      if (t.startsWith('- ') || (t.startsWith('*') && t.endsWith('*'))) continue;
      if (t.startsWith('**') && (t.endsWith('**') || t.includes(' - '))) continue; // Finding titles or category labels

      // Check for backticks in regular content
      if (t.includes('`')) {
        fails.push(`Backtick in content (line ${i+1}): "${t.substring(0, 40)}"`);
        break; // Only report first occurrence
      }
    }

    // === SECTIONS PRESENT ===
    const sections = lines.filter(l => l.trim().startsWith('## ')).map(l => l.trim().replace('## ', ''));
    const required = ['Summary', 'Experience', 'Skills', 'Education'];
    const recommended = ['Certifications'];
    if (config.evidence.include && config.evidence.title) required.push(config.evidence.title);

    for (const s of required) {
      if (!sections.some(sec => sec.toLowerCase().includes(s.toLowerCase()))) {
        fails.push(`Missing required section: ${s}`);
      }
    }
    for (const s of recommended) {
      if (!sections.some(sec => sec.toLowerCase().includes(s.toLowerCase()))) {
        fails.push(`Missing recommended section: ${s} (will leave empty space on page 2)`);
      }
    }
    passes.push(`Sections present: ${sections.join(', ')}`);

    // === HEADER FORMAT ===
    const line1 = lines[0]?.trim() || '';
    const line3 = lines[2]?.trim() || '';
    const line4 = lines[3]?.trim() || '';

    if (!line1.startsWith('# ')) fails.push('Header: line 1 not # NAME format');
    if (line1.replace(/^#\s*/, '').toLocaleLowerCase() !== config.header.name.toLocaleLowerCase()) {
      fails.push('Header: candidate name does not match config/profile.yml');
    }
    if (!line3.startsWith('**') || !line3.endsWith('**')) {
      fails.push('Header: role title line must be wrapped in **');
    }
    if (config.header.location) {
      if (!line3.includes('|')) fails.push('Header: configured location requires a | separator on the role title line');
      if (!line3.includes(config.header.location)) fails.push('Header: configured location missing from role title line');
    } else if (line3.includes('|')) {
      fails.push('Header: location is configured to be omitted but role title line includes |');
    }
    for (const value of [
      config.contact.email,
      config.contact.phone,
      ...config.contact.links.map(link => link.text),
    ].filter(Boolean)) {
      if (!line4.includes(value)) fails.push(`Header: missing configured contact value "${value}"`);
    }
    const contactCount = [
      config.contact.email,
      config.contact.phone,
      ...config.contact.links.map(link => link.text),
    ].filter(Boolean).length;
    if (contactCount > 1 && !line4.includes('·')) fails.push('Header: missing · separator in contact');
  }

  // === ROLE TYPE DETECTION ===
  const jdPath = path.join(dir, 'jd.md');

  // isContract must be defined BEFORE the Playwright orphan block (which references it)
  const isContract = (() => {
    if(config.role_type) return config.role_type === "CONTRACT";
    if (/^\[C\](?:\s|$)/i.test(role)) return true;
    const rtPath = path.join(dir, 'role_type.txt');
    if (fs.existsSync(rtPath)) {
      return fs.readFileSync(rtPath, 'utf-8').trim().toLowerCase() === 'contract';
    }
    if (fs.existsSync(jdPath)) {
      const jd = fs.readFileSync(jdPath, 'utf-8').toLowerCase();
      if (jd.includes('contract') && (jd.includes('w-2') || jd.includes('w2') || jd.includes('c2c') || jd.includes('staffing') || jd.includes('hourly'))) return true;
    }
    return false;
  })();

  // === COVER LETTER CHECKS ===
  if (fs.existsSync(clPath) && config.artifacts.cover_letter) {
    const cl = fs.readFileSync(clPath, 'utf-8');
    const clLines = cl.split('\n');

    // Header present
    if (!clLines[0]?.trim().startsWith('# ')) fails.push('CL: missing # NAME header');

    // Date present
    if (!clLines.some(l => l.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Apr)/i))) {
      fails.push('CL: missing date line');
    }

    // Salutation present
    if (!clLines.some(l => l.trim().startsWith('Dear '))) {
      fails.push('CL: missing Dear salutation');
    }

    // P1 not starting with I
    const dearIdx = clLines.findIndex(l => l.trim().startsWith('Dear '));
    if (dearIdx >= 0) {
      for (let i = dearIdx + 1; i < clLines.length; i++) {
        const t = clLines[i].trim();
        if (t === '') continue;
        if (t.startsWith('I ') || t.startsWith("I'm") || t.startsWith("I've")) {
          fails.push(`CL: P1 opens with "I": "${t.substring(0, 30)}"`);
        }
        break;
      }
    }

    // No bold in signature
    const lastLines = clLines.slice(-5);
    // Flag only if signature uses **Name** (mixed case) format — ALL CAPS bold is stripped by generator
    const nameFirstWord = config.contact.full_name.split(/\s+/)[0];
    if (lastLines.some(l => l.includes(`**${nameFirstWord} `))) {
      fails.push('CL: signature name has **bold** markers — use plain text or # H1');
    }

    // No "I look forward to" or "Sincerely"
    if (cl.includes('I look forward to')) fails.push('CL: contains "I look forward to"');
    if (cl.includes('Sincerely')) fails.push('CL: contains "Sincerely"');
    if (cl.includes('Best regards')) fails.push('CL: contains "Best regards"');

    for (const link of config.contact.links) {
      if (!cl.includes(link.text)) fails.push(`CL: missing configured ${link.label} link`);
    }

    passes.push('CL structure checked');
  } else if (fs.existsSync(clPath)) {
    passes.push('CL structure skipped: artifacts.cover_letter is disabled');
  }

  // === CONTENT INTEGRITY CHECK ===
  // Parse every section of resume.md and verify each item appears in the rendered HTML.
  // Catches silent parser drops: a section/bullet/skill/company present in .md but missing from output.
  // resume-rendered.html is saved by generate-html-pdf.mjs alongside the PDF
  const htmlPath = (() => {
    const candidates = ['resume-rendered.html', 'resume.html'];
    for (const c of candidates) {
      const p = path.join(dir, c);
      if (fs.existsSync(p)) return p;
    }
    // fallback: any *-Resume.html
    const all = fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith('-Resume.html')) : [];
    return all.length > 0 ? path.join(dir, all[0]) : null;
  })();

  if (htmlPath && fs.existsSync(htmlPath) && fs.existsSync(resumePath)) {
    const html = fs.readFileSync(htmlPath, 'utf-8');

    // Keep inline text adjacent; only block elements introduce text boundaries.
    const htmlText = html
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
      .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
      .replace(/<(?:br|hr)\b[^>]*>|<\/(?:div|p|li|ul|ol|table|tr|td|th|h[1-6]|section|blockquote|pre)\s*>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&#39;/g, "'").replace(/&quot;/g, '"')
      .replace(/\s+/g, ' ');

    // Normalize a string for comparison: strip markdown syntax, collapse whitespace, normalize hyphens, lowercase
    function norm(s) {
      return s
        .replace(/\*\*/g, '').replace(/\*/g, '').replace(/`/g, '')
        .replace(/\s+-\s+/g, '-')   // "Zero - Signature" → "Zero-Signature" (parser splits on hyphens)
        .replace(/\s+([,;.:])/g, '$1')  // remove spaces before punctuation (tag-stripping inserts them)
        .replace(/\s+/g, ' ').trim().toLowerCase();
    }

    // Normalized HTML text (same normalization as norm()) for comparison
    const htmlTextNorm = norm(htmlText);

    // Check if a phrase (min 6 chars) appears in the HTML text
    function inHtml(phrase) {
      const p = norm(phrase);
      if (p.length < 6) return true; // too short to be meaningful
      return htmlTextNorm.includes(p);
    }

    const mdLines = fs.readFileSync(resumePath, 'utf-8').split('\n');

    let currentSec = '';
    let contentIntegrityFails = 0;
    let contentIntegrityPasses = 0;

    // Track section headings — verify each rendered ## section appears in HTML.
    const sectionHeadings = mdLines.filter(l => l.trim().match(/^## /)).map(l => l.trim().replace(/^## /, ''));
    for (const heading of sectionHeadings) {
      if (!inHtml(heading)) {
        fails.push(`CONTENT INTEGRITY: Section "## ${heading}" missing from rendered HTML`);
        contentIntegrityFails++;
      } else {
        contentIntegrityPasses++;
      }
    }

    // Walk every line and check content items by section
    for (let i = 0; i < mdLines.length; i++) {
      const raw = mdLines[i];
      const t = raw.trim();

      if (t.match(/^## /)) {
        currentSec = t.replace(/^## /, '').toLowerCase();
        continue;
      }
      if (t === '' || t === '---' || t.match(/^\|[-|]+\|$/)) continue;

      // Summary bullets / prose
      if (currentSec.includes('summary')) {
        if (t.startsWith('- ') || t.startsWith('• ')) {
          // Check first 10 words of the bullet (enough to uniquely identify it)
          const phrase = norm(t.replace(/^[-•]\s+/, '')).split(' ').slice(0, 10).join(' ');
          if (!inHtml(phrase)) {
            fails.push(`CONTENT INTEGRITY: Summary bullet missing from HTML: "${phrase.substring(0, 50)}..."`);
            contentIntegrityFails++;
          } else contentIntegrityPasses++;
        } else if (!t.startsWith('#') && t.length > 15) {
          // Prose — check first 12 words
          const phrase = norm(t).split(' ').slice(0, 12).join(' ');
          if (!inHtml(phrase)) {
            fails.push(`CONTENT INTEGRITY: Summary prose missing from HTML: "${phrase.substring(0, 50)}..."`);
            contentIntegrityFails++;
          } else contentIntegrityPasses++;
        }
        continue;
      }

      // Skills lines: "Category: items | Category: items"
      // ATS check: verify both category labels AND first item of each column appear in HTML.
      // This catches the case where one column is silently dropped during rendering.
      if (currentSec.includes('skill') && t.includes(':') && t.includes('|') && !t.includes('|---')) {
        const pairs = t.split('|').map(s => s.trim()).filter(Boolean);
        for (const pair of pairs) {
          const colonIdx = pair.indexOf(':');
          if (colonIdx === -1) continue;
          const label = pair.slice(0, colonIdx).trim();
          const value = pair.slice(colonIdx + 1).trim();

          // Check label
          if (label.length > 2 && !inHtml(label)) {
            fails.push(`ATS/CONTENT: Skills category "${label}" missing from rendered HTML — column may be dropped`);
            contentIntegrityFails++;
          } else if (label.length > 2) contentIntegrityPasses++;

          // Check first significant item in the value list (ATS hit confirmation)
          if (value) {
            const firstItem = value.split(',')[0].trim().replace(/\*\*/g, '');
            const firstItemNorm = norm(firstItem);
            if (firstItemNorm.length > 3 && !inHtml(firstItemNorm)) {
              fails.push(`ATS/CONTENT: First skill item "${firstItem}" in category "${label}" missing from HTML`);
              contentIntegrityFails++;
            } else if (firstItemNorm.length > 3) contentIntegrityPasses++;
          }
        }
        continue;
      }

      // Company headers (### Company | Location)
      if (t.startsWith('### ')) {
        const companyName = t.slice(4).split(/\s*\|/)[0].trim();
        if (companyName && !inHtml(companyName)) {
          fails.push(`CONTENT INTEGRITY: Company/institution "${companyName}" missing from HTML`);
          contentIntegrityFails++;
        } else if (companyName) contentIntegrityPasses++;
        continue;
      }

      // Experience / configured evidence / project bullets
      if (t.startsWith('- ') && (
        currentSec.includes('experience') ||
        currentSec === config.evidence.title.toLocaleLowerCase() ||
        currentSec.includes('project')
      )) {
        const phrase = norm(t.replace(/^- /, '')).split(' ').slice(0, 8).join(' ');
        if (phrase.length >= 6 && !inHtml(phrase)) {
          fails.push(`CONTENT INTEGRITY: Bullet missing from HTML [${currentSec}]: "${phrase.substring(0, 50)}..."`);
          contentIntegrityFails++;
        } else if (phrase.length >= 6) contentIntegrityPasses++;
        continue;
      }

      // Certifications bullets
      if (t.startsWith('- ') && currentSec.includes('cert')) {
        const phrase = norm(t.replace(/^- /, '')).split(' ').slice(0, 5).join(' ');
        if (phrase.length >= 6 && !inHtml(phrase)) {
          fails.push(`CONTENT INTEGRITY: Certification missing from HTML: "${phrase.substring(0, 50)}"`);
          contentIntegrityFails++;
        } else if (phrase.length >= 6) contentIntegrityPasses++;
        continue;
      }

      // Environment lines
      if (t.match(/^\*\*Environment[:\s]/i) || t.match(/^Environment:/i)) {
        const envText = norm(t).split(' ').slice(0, 6).join(' ');
        if (!inHtml(envText.replace(/environment[:\s]*/i, '').trim().split(' ')[0])) {
          fails.push(`CONTENT INTEGRITY: Environment line content missing from HTML: "${t.substring(0, 60)}"`);
          contentIntegrityFails++;
        } else contentIntegrityPasses++;
        continue;
      }

      // Configured evidence title lines (**Title** - Context)
      if (
        currentSec === config.evidence.title.toLocaleLowerCase()
        && t.startsWith('**')
        && !t.startsWith('- ')
      ) {
        // Extract title-only (before " - Company") so norm() hyphen-collapse doesn't merge them
        const rawTitle = t.replace(/\*\*/g, '').trim().split(/\s+-\s+/)[0];
        const titleText = norm(rawTitle).split(' ').slice(0, 5).join(' ');
        if (titleText.length >= 6 && !inHtml(titleText)) {
          fails.push(`CONTENT INTEGRITY: Notable Finding title missing from HTML: "${titleText.substring(0, 50)}"`);
          contentIntegrityFails++;
        } else if (titleText.length >= 6) contentIntegrityPasses++;
        continue;
      }
    }

    if (contentIntegrityFails === 0) {
      passes.push(`Content integrity: all ${contentIntegrityPasses} checked items present in rendered HTML`);
    }
    // Individual failures already pushed above with CONTENT INTEGRITY prefix
  }

  // === ORPHAN WORD CHECK (Playwright — measures actual rendered line widths) ===
  if (htmlPath && fs.existsSync(htmlPath)) {
    try {
      await rendererSession.withPage(config, async page => {
      // Set viewport to match PDF content width: 8.5" paper − 0.6" L − 0.6" R = 7.3" = 700px at 96 DPI
      // This makes orphan detection match what the user sees in the PDF, not the wider HTML render
      await page.setViewportSize({ width: 700, height: 1100 });
      await page.goto(`file://${path.resolve(htmlPath)}`);

      const orphanBullets = await page.evaluate(() => {
        const result = [];
        const items = Array.from(document.querySelectorAll('li'));

        for (const li of items) {
          const liRect = li.getBoundingClientRect();
          const style = window.getComputedStyle(li);
          const lineHeight = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.4;
          if (!lineHeight || lineHeight <= 0 || liRect.width <= 0) continue;
          const numLines = Math.round(liRect.height / lineHeight);
          if (numLines < 2) continue; // single-line bullet — no orphan possible

          // Find the last non-empty text node inside the li
          const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT);
          let lastTextNode = null;
          let node;
          while ((node = walker.nextNode())) {
            if (node.textContent.trim()) lastTextNode = node;
          }
          if (!lastTextNode || lastTextNode.length === 0) continue;

          // Measure the right edge of the last character
          const range = document.createRange();
          range.setStart(lastTextNode, lastTextNode.length - 1);
          range.setEnd(lastTextNode, lastTextNode.length);
          const lastCharRect = range.getBoundingClientRect();

          // Width used on the last line = right edge of last char minus left edge of li
          const lastLineWidth = lastCharRect.right - liRect.left;
          const ratio = lastLineWidth / liRect.width;

          if (ratio < 0.35) {
            result.push({
              text: li.textContent.substring(0, 80).replace(/\s+/g, ' ').trim(),
              lines: numLines,
              pct: Math.round(ratio * 100)
            });
          }
        }
        return result;
      });

      if (orphanBullets.length > 0) {
        for (const b of orphanBullets) {
          fails.push(`ORPHAN: ${b.lines}-line bullet, last line ${b.pct}% full — rephrase to fill or shorten: "${b.text.substring(0, 55)}..."`);
        }
      } else {
        passes.push('Orphan check: 0 orphan words detected');
      }

      // === LAST-PAGE FILL CHECK (contract only — catches sparse 3rd/4th page) ===
      // PDF page at Letter size: 11" = 1056px at 96 DPI. Margins: top 0.40" + bottom 0.30" = content 989px per page.
      // Estimate last-page fill from total document height vs known page count.
      if (isContract) {
        const resumePdf2 = fs.existsSync(dir) ? fs.readdirSync(dir).find(f => f.endsWith('-Resume.pdf')) : null;
        const pdfPages = resumePdf2 ? getPageCount(path.join(dir, resumePdf2)) : -1;
        if (pdfPages >= 2) {
          const docHeight = await page.evaluate(() => document.body.scrollHeight);
          const PAGE_CONTENT_PX = 989; // 11" - 0.70" margins at 96 DPI
          const lastPageFill = (docHeight - (pdfPages - 1) * PAGE_CONTENT_PX) / PAGE_CONTENT_PX;
          const pct = Math.round(lastPageFill * 100);
          if (lastPageFill < 0.40) {
            fails.push(`Last page (page ${pdfPages}) is only ~${pct}% full — must be ≥40% or tighten to ${pdfPages-1} pages; add bullet depth or merge thin sections`);
          } else {
            passes.push(`Last page fill: ~${pct}% (≥40% target met)`);
          }
        }
      }

      });
    } catch (e) {
      fails.push(`Orphan check failed: ${(e.message || String(e)).substring(0, 80)}`);
    }
  }

  // === PAGE COUNT CHECK (role-type-aware) ===
  // Contract roles ([C] prefix on parent dir, or role_type.txt = "contract") → 3-6 pages
  // Full-time → 2 pages
  // isContract is now defined earlier (before the Playwright block) — do not re-declare here

  const resumePdf = fs.readdirSync(dir).find(f => f.endsWith('-Resume.pdf'));
  if(!resumePdf)fails.push('Resume PDF NOT FOUND');
  if (resumePdf) {
    const pages = getPageCount(path.join(dir, resumePdf));
    const issue = pageCountIssue(pages, isContract);
    if (issue) fails.push(issue);
    else if (isContract) passes.push(`Contract resume PDF: ${pages} pages (3-6 target met)`);
    else passes.push(`Resume PDF: ${pages} pages`);
  }

  // === PDF TEXT LAYER CHECK (fix 13) ===
  // Verify PDF has selectable text, not flattened image. ATS cannot read image-only PDFs.
  const resumePdfForText = fs.readdirSync(dir).find(f => f.endsWith('-Resume.pdf'));
  if (resumePdfForText) {
    try {
      // Use pdftotext if available, otherwise fall back to strings grep for text objects
      let textFound = false;
      try {
        const pdfText = execFileSync(
          'pdftotext',
          [path.join(dir, resumePdfForText), '-'],
          { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 10000 },
        );
        textFound = pdfText.replace(/\s/g, '').length > 50;
      } catch {
        // pdftotext not available — fall back to checking for text stream markers in raw bytes
        const raw = execFileSync(
          'strings',
          [path.join(dir, resumePdfForText)],
          { encoding: 'utf8', maxBuffer: 5 * 1024 * 1024 },
        );
        textFound = /BT\s|\/Font|Tj\s|TJ\s/.test(raw);
      }
      if (!textFound) fails.push('Resume PDF: text layer missing or empty — PDF may be image-only; ATS cannot parse keywords');
      else passes.push('Resume PDF: text layer present (ATS-parseable)');
    } catch (error) {
      fails.push(`Resume PDF: text layer check failed (${error.message || error})`);
    }
  }

  // === REPORT ===
  console.log(`\n=== ${label} ===`);
  if (fails.length === 0) {
    console.log(`  VISUAL PASS (${passes.length} checks)`);
  } else {
    for (const f of fails) console.log(`  VISUAL FAIL: ${f}`);
  }
  console.log(`  ${fails.length} visual failures, ${passes.length} passes`);

  totalFails += fails.length;
  totalPasses += passes.length;
  return fails.length;
  } finally { if (ownsRenderer) await rendererSession.close(); }
}

async function main() {
  const config = loadCandidateConfig(PROJECT_ROOT, {
    artifact: 'pdf',
    requireCv: true,
  });
  const args = RUNTIME.args;
  if (args[0] === '--all') {
    for (const dir of listRoleDirectories(config)) {
      if (fs.existsSync(path.join(dir, 'resume.md'))) {
        await verifyVisualDirectory(dir, config);
      }
    }
    console.log(`\n=== VISUAL TOTAL: ${totalFails} failures, ${totalPasses} passes ===`);
    if (totalFails > 0) process.exit(1);
  } else if (args[0]) {
    const dir = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, args[0]),
      'Role output directory',
    );
    const failures = await verifyVisualDirectory(dir, config);
    if (failures > 0) process.exit(1);
  } else {
    console.log('Usage: node verify-visual.mjs --all | <dir>');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
