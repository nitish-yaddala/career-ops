#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * verify-resume.mjs — Post-generation verification
 * Runs after every resume/cover-letter generation to catch issues
 * before the user sees them.
 *
 * Usage:
 *   node verify-resume.mjs <dir>        # verify one directory
 *   node verify-resume.mjs --all        # verify all application dirs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';

const RUNTIME = runtimeContext(import.meta.url);
const ENGINE_ROOT = RUNTIME.engineRoot;
const PROJECT_ROOT = RUNTIME.workspaceRoot;

let totalFails = 0;
let totalPasses = 0;

function configuredContactValues(config) {
  return [
    config.contact.email,
    config.contact.phone,
    ...config.contact.links.map(link => link.text),
  ].filter(Boolean);
}

export function extractExperienceEmployers(lines) {
  const employers = [];
  let inExperience = false;
  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed.startsWith('## ')) {
      inExperience = /^## (professional )?experience\b/i.test(trimmed);
      continue;
    }
    if (inExperience && trimmed.startsWith('### ')) {
      employers.push(trimmed.slice(4).split(/\s*[|·]/)[0].trim());
    }
  }
  return employers.filter(Boolean);
}

function employerAliases(value) {
  const words = value.toLocaleLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .filter(word => !['co', 'company', 'corp', 'corporation', 'inc', 'llc', 'ltd', 'limited', 'plc'].includes(word));
  const canonical = words.join(' ');
  const acronym = words.length > 1 ? words.map(word => word[0]).join('') : canonical;
  return new Set([canonical, acronym].filter(Boolean));
}

export function unexpectedEmployers(lines, expectedEmployers) {
  const expectedAliases = expectedEmployers.map(employerAliases);
  return extractExperienceEmployers(lines).filter(company => {
    const aliases = employerAliases(company);
    return !expectedAliases.some(expected => [...aliases].some(alias => expected.has(alias)));
  });
}

export function verifyResumeDirectory(dir, config) {
  assertCandidateMasterReady(config);
  dir = assertCandidateArtifactDirectory(config, dir);
  const company = path.basename(path.dirname(dir));
  const role = path.basename(dir);
  const label = `${company}/${role}`;
  const fails = [];
  const passes = [];

  const resumePath = path.join(dir, 'resume.md');
  if (!fs.existsSync(resumePath)) fails.push('resume.md NOT FOUND');
  const clPath = path.join(dir, 'cover-letter.md');

  // === RESUME CHECKS ===
  if (fs.existsSync(resumePath)) {
    const resume = fs.readFileSync(resumePath, 'utf-8');
    const lines = resume.split('\n');
    const bulletLines = lines.filter(l => l.trim().startsWith('- '));

    // 1. Double hyphens (excluding --- horizontal rules)
    const dh = lines.filter(l => l.includes(' -- ') && !l.startsWith('---')).length;
    if (dh > 0) fails.push(`Resume: ${dh} double hyphens (--) found`);
    else passes.push('Resume: no double hyphens');

    // 2. Em dashes
    const em = lines.filter(l => l.includes('—')).length;
    if (em > 0) fails.push(`Resume: ${em} em dashes (—) found`);
    else passes.push('Resume: no em dashes');

    // 3. Banned verb openers
    const bannedVerbs = /^- (Performed|Conducted|Ran |Executed|Tested |Assessed|Reviewed |Analyzed|Identified |Authored |Supported )/i;
    const banned = bulletLines.filter(l => bannedVerbs.test(l.trim())).length;
    if (banned > 0) fails.push(`Resume: ${banned} banned verb openers`);
    else passes.push('Resume: no banned verbs');

    // 4. Markdown table syntax in skills
    const mdTable = lines.filter(l => l.includes('|---')).length;
    if (mdTable > 0) fails.push(`Resume: ${mdTable} markdown table syntax (|---) in skills`);
    else passes.push('Resume: no markdown tables');

    // 4b. Backticks (must be ZERO — no code syntax in resumes)
    const backticks = lines.filter(l => l.includes('`') && !l.startsWith('#')).length;
    if (backticks > 0) fails.push(`Resume: ${backticks} lines with backticks found`);
    else passes.push('Resume: no backticks');

    // 5. Skills two-column grid check + no bold in skills
    const skillsStart = lines.findIndex(l => l.trim().match(/^## Skills/i));
    if (skillsStart >= 0) {
      let hasGrid = false;
      let hasBoldInSkills = false;
      for (let i = skillsStart + 1; i < lines.length && i < skillsStart + 20; i++) {
        if (lines[i].trim().startsWith('## ')) break;
        if (lines[i].includes(':') && lines[i].includes('|') && !lines[i].includes('|---')) {
          hasGrid = true;
        }
        if (lines[i].includes('**') && !lines[i].startsWith('## ')) {
          hasBoldInSkills = true;
        }
      }
      if (!hasGrid) fails.push('Resume: skills section NOT in two-column grid format');
      else passes.push('Resume: skills in two-column grid');
      if (hasBoldInSkills) fails.push('Resume: bold (**) found in skills section (banned)');
      else passes.push('Resume: no bold in skills');
    }

    // 5b. No bold in summary + summary has actual content
    const summaryStart = lines.findIndex(l => l.trim().match(/^## Summary/i));
    if (summaryStart >= 0) {
      let boldInSummary = false;
      let summaryContentLines = 0;
      for (let i = summaryStart + 1; i < lines.length; i++) {
        if (lines[i].trim().startsWith('---') || lines[i].trim().match(/^## /)) break;
        if (lines[i].includes('**')) boldInSummary = true;
        if (lines[i].trim().length > 10 && !lines[i].trim().startsWith('#')) summaryContentLines++;
      }
      if (boldInSummary) fails.push('Resume: bold (**) found in summary (banned)');
      else passes.push('Resume: no bold in summary');
      if (summaryContentLines === 0) fails.push('Resume: Summary section is empty — no content lines found (will render as blank)');
      else passes.push(`Resume: Summary has ${summaryContentLines} content line(s)`);
    } else {
      fails.push('Resume: ## Summary section missing');
    }

    // 5c. Forbidden sections — CORE COMPETENCIES and INDEPENDENT RESEARCH must not exist
    const hasCoreComp = lines.some(l => l.trim().match(/^## CORE COMPETENCIES/i));
    if (hasCoreComp) fails.push('Resume: ## CORE COMPETENCIES section found (banned — use ## Skills with pipe-grid format)');
    else passes.push('Resume: no CORE COMPETENCIES section');

    const hasIndepResearch = lines.some(l => l.trim().match(/^## Independent Research/i));
    if (hasIndepResearch) fails.push('Resume: ## Independent Research section found (banned — content belongs in Notable Findings bullets)');
    else passes.push('Resume: no Independent Research section');

    // 5d. Configured evidence format — must NOT use · separator inline
    const evidenceTitle = config.evidence.title;
    const nfStart = evidenceTitle
      ? lines.findIndex(l => l.trim().toLocaleLowerCase() === `## ${evidenceTitle}`.toLocaleLowerCase())
      : -1;
    if (config.evidence.include && nfStart < 0) {
      fails.push(`Resume: configured evidence section "## ${evidenceTitle}" is missing`);
    } else if (nfStart >= 0) {
      let badNfFormat = false;
      for (let i = nfStart + 1; i < lines.length; i++) {
        if (lines[i].trim().match(/^## /)) break;
        // Flag if a Notable Findings entry line uses · as separator (inline prose format)
        if (lines[i].includes('·') && lines[i].includes('**')) {
          badNfFormat = true;
          break;
        }
      }
      if (badNfFormat) fails.push(`Resume: ${evidenceTitle} uses · inline format (banned — use **Title** - Source on one line + bullet lines)`);
      else passes.push(`Resume: ${evidenceTitle} format OK`);
    }

    // 6. Configured optional links
    for (const link of config.contact.links) {
      if (!resume.includes(link.text)) fails.push(`Resume: missing configured ${link.label} link`);
      else passes.push(`Resume: configured ${link.label} link present`);
    }

    // 7. Contact line checks (email, · separator, no | separator)
    const contactValues = configuredContactValues(config);
    const contactLine = lines.find(line => (
      !line.startsWith('#')
      && contactValues.some(value => line.includes(value))
    ));
    if (!contactLine) {
      fails.push('Resume: configured contact line not found');
    } else {
      for (const value of contactValues) {
        if (!contactLine.includes(value)) fails.push(`Resume: contact line missing configured value "${value}"`);
      }
      if (contactValues.every(value => contactLine.includes(value))) {
        passes.push('Resume: contact line contains all configured values');
      }

      if (contactValues.length <= 1 || contactLine.includes('·')) passes.push('Resume: contact separator · OK');
      else fails.push('Resume: contact line missing · separator — use middle dot U+00B7');

      if (contactLine.includes(' | ') && !contactLine.startsWith('**')) {
        fails.push('Resume: contact line uses | separator instead of ·');
      }
    }

    // 8a. Employer whitelist — candidate-derived and shared across FT/contract verification
    const companyHeaders = extractExperienceEmployers(lines);
    const unknownEmployers = unexpectedEmployers(lines, config.cv.expected_employers);
    if (unknownEmployers.length > 0) {
      fails.push(`Resume: unknown employer(s) not in cv.md — possible hallucination: ${unknownEmployers.join(', ')}`);
    } else if (companyHeaders.length > 0) {
      passes.push(`Resume: all ${companyHeaders.length} employer/institution names match cv.md`);
    }

    // 8b. Education — correct institutions, no dates, no location
    const eduStart = lines.findIndex(l => l.trim().match(/^## Education/i));
    if (eduStart >= 0) {
      for (let i = eduStart + 1; i < lines.length && i < eduStart + 15; i++) {
        if (lines[i].trim().startsWith('## ')) break;
        if (lines[i].match(/\b(20\d{2})\b/) && !lines[i].startsWith('#')) {
          fails.push(`Resume: education has dates on line ${i + 1}: "${lines[i].trim().substring(0, 60)}"`);
          break;
        }
        if (lines[i].trim().startsWith('### ') && lines[i].includes('|')) {
          fails.push(`Resume: education has location on line ${i + 1}`);
          break;
        }
      }
    }

    // 9. Bold keyword count in bullets
    const boldCount = bulletLines.filter(l => /\*\*[^*]+\*\*/.test(l)).length;
    if (boldCount < 7) fails.push(`Resume: only ${boldCount} bolded keywords in bullets (need 7+)`);
    else passes.push(`Resume: ${boldCount} bolded keywords in bullets`);

    // 9b. 6-second scan test — first bullet under most recent engagement must have bold keyword (fix 6)
    const firstEngagementIdx = lines.findIndex(l => l.trim().startsWith('### '));
    if (firstEngagementIdx >= 0) {
      let firstBullet = '';
      for (let i = firstEngagementIdx + 1; i < lines.length; i++) {
        if (lines[i].trim().startsWith('- ')) { firstBullet = lines[i].trim(); break; }
      }
      if (firstBullet && !/\*\*[^*]+\*\*/.test(firstBullet)) {
        fails.push('Resume: first bullet under most recent engagement has no bold keyword — 6-second scan: primary signal invisible to screener');
      } else if (firstBullet) {
        passes.push('Resume: first bullet under most recent engagement has bold keyword (6-second scan OK)');
      }
    }


    // 9d. "So what" audit — bullets must have outcome signal (fix 11)
    // Outcome signal = number OR severity word OR result verb OR bounty/CVE mention
    const outcomePattern = /\d+|%|\bcritical\b|\bhigh\b|\bcve\b|\bbounty\b|\bconfirm|\bmitigat|\bresolv|\bdiscover|\buncovere|\bbypasse|\bexposed\b|\bcompromis|\bescalat|\bimpacted\b|\beliminat|\bdelivered\b|\bdeliver\b|\bproduced\b|\bproduc|\bprevented\b|\bprevent|\breduced\b|\breduc|\bscanned\b|\bscann|\benabled\b|\bsupported\b|\bacceler|\bstreamlin|\bautomated\b|\bblock|\bdetected\b|\bdetect|\bidentif|\bpinpoint|\bsurface|\btraced\b|\bvalidat|\bcaught\b|\bstrengthen|\benhance|\bimprov|\bbuilt\b|\bbuilt\b|\bdeploy|\bflaged|\bflagg|\bsecured\b|\bestablish|\barchitect|\bintegrated\b|\bintroduc/i;
    const noOutcomeBullets = bulletLines.filter(l => {
      const t = l.trim().replace(/\*\*/g, '');
      return !outcomePattern.test(t) && t.length > 50;
    });
    if (noOutcomeBullets.length > 2) {
      fails.push(`Resume: ${noOutcomeBullets.length} bullet(s) have no outcome signal (number/severity/result) — "so what" test failed on: "${noOutcomeBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push(`Resume: "so what" test OK — ${noOutcomeBullets.length} borderline bullet(s)`);
    }

    // 9e. Impact-first audit — first 4-5 words of each bullet must signal outcome, not activity
    // Banned openers already caught elsewhere; this checks for buried impact (activity-first structure)
    const activityFirstPattern = /^- (Created|Developed|Implemented|Wrote|Established|Deployed|Integrated|Managed|Coordinated|Helped|Assisted|Worked|Used|Leveraged|Applied|Performed|Configured|Maintained|Monitored|Participated|Contributed|Collaborated)\b/i;
    const impactFirstPattern = /^- (\*\*)?[A-Z][a-z]*(ed|d)\b.*(\d+|critical|high|cve|bypass|escalat|comprom|expos|discov|resolv|mitigat|prevent|eliminat|reduc|improv|achiev)/i;
    const activityFirstBullets = bulletLines.filter(l => {
      const t = l.trim();
      if (t.length < 60) return false;
      // Flag if opener is a process/activity verb AND there's no impact signal in first 15 words
      if (!activityFirstPattern.test(t)) return false;
      const first15 = t.split(/\s+/).slice(0, 15).join(' ');
      return !outcomePattern.test(first15);
    });
    if (activityFirstBullets.length > 2) {
      fails.push(`Resume: ${activityFirstBullets.length} bullet(s) open with activity verb and bury the impact — rewrite to lead with outcome: "${activityFirstBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push(`Resume: impact-first OK — ${activityFirstBullets.length} activity-first bullet(s) (threshold: ≤2)`);
    }

    // 9h. Consequence-first audit — discovery verb (Caught/Surfaced) + specific CVSS severity = severity must lead
    // When an accepted score like "High 8.2" or "Critical 9.1" exists in a Caught/Surfaced bullet, move it to opener
    const discoveryOpenerPat = /^- (\*\*)?(Caught|Surfaced)\b/i;
    const specificCVSSPat = /\bHigh\s+\d+\.\d+|\bCritical\s+\d+\.\d+|accepted\s+High|accepted\s+Critical|\(\s*High\s+\d|\(\s*Critical\s+\d/i;
    const buriedSeverityBullets = bulletLines.filter(l => {
      const t = l.trim();
      return discoveryOpenerPat.test(t) && specificCVSSPat.test(t);
    });
    if (buriedSeverityBullets.length > 0) {
      fails.push(`Resume: ${buriedSeverityBullets.length} bullet(s) bury confirmed CVSS severity behind discovery opener — move severity/consequence to lead the bullet: "${buriedSeverityBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push('Resume: consequence-first OK — no buried CVSS severity in Caught/Surfaced bullets');
    }

    // 9f. Passive voice audit
    const passivePattern = /\b(was|were|been)\s+(identified|confirmed|found|discovered|reported|surfaced|caught|flagged|noted|tested|reviewed|assessed|analyzed|conducted|performed|executed)\b/i;
    const passiveBullets = bulletLines.filter(l => passivePattern.test(l));
    if (passiveBullets.length > 0) {
      fails.push(`Resume: ${passiveBullets.length} bullet(s) use passive voice — rewrite to active: "${passiveBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push('Resume: no passive voice in bullets');
    }

    // 9g. Vague quantifier audit
    const vagueQuantPattern = /\b(multiple|several|various|a number of|many|numerous)\b/i;
    const vagueQuantBullets = bulletLines.filter(l => vagueQuantPattern.test(l));
    if (vagueQuantBullets.length > 0) {
      fails.push(`Resume: ${vagueQuantBullets.length} bullet(s) use vague quantifiers (multiple/several/various) — replace with specific count or named system: "${vagueQuantBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push('Resume: no vague quantifiers in bullets');
    }

    // 10. Bullet counts per company
    let currentCompany = '';
    let bulletCount = 0;
    let catCount = 0;
    const companyCounts = [];

    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('### ')) {
        if (currentCompany && bulletCount > 0) {
          companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
        }
        currentCompany = t.replace('### ', '');
        bulletCount = 0;
        catCount = 0;
      } else if (t.startsWith('**') && t.endsWith('**') && !t.startsWith('- ')) {
        catCount++;
      } else if (t.startsWith('- ')) {
        bulletCount++;
      } else if (t.startsWith('## ') && currentCompany) {
        companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
        currentCompany = '';
        bulletCount = 0;
        catCount = 0;
      }
    }
    if (currentCompany && bulletCount > 0) {
      companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
    }

    for (const cc of companyCounts) {
      if (cc.bullets > 12) fails.push(`Resume: ${cc.company} has ${cc.bullets} bullets (max 12 pre-triage)`);
      if (cc.cats > 3) fails.push(`Resume: ${cc.company} has ${cc.cats} categories (max 3)`);
      // 10c. Category clustering gate — 8+ flat bullets with no category headers is banned
      if (cc.bullets >= 8 && cc.cats === 0) {
        fails.push(`Resume: ${cc.company} has ${cc.bullets} bullets with no category headers — group into 2-3 labeled categories when bullet count ≥ 8`);
      } else if (cc.bullets >= 8 && cc.cats > 0) {
        passes.push(`Resume: ${cc.company} has ${cc.bullets} bullets across ${cc.cats} categories — OK`);
      }
    }

    // 11. Z-presence heuristic — bullets > 60 chars should contain a method signal word
    // Guards against Y-only bullets that pass narrative checks but lack the HOW component.
    const methodSignals = /\bvia\b|\busing\b|\bthrough\b|\bwith\b|\bby\b|burp|semgrep|nuclei|nmap|cloudwatch|splunk|datadog|terraform|ansible|pwntools|ghidra|idor|sqli|xss|ssrf|csrf|rce|lfi|ssti|jwt|iam|oauth|saml|sdk|api|cicd|ci\/cd|pipeline|scanner|script|rule|polic|query|regex|hook|plugin|playbook|trivy|grype|prowler|scoutsuite|checkov|tfsec|veracode|snyk|sonar|codeql|scp|scim|ldap|kube|ecr|s3|ec2|gke|aks|eks|siem|soar|edr|waf|sast|dast|iast|source.to.sink|taint|flow analysis|json|python|endpoint|manual|sink|orm|param|framework|enumerat/i;
    const zAbsentBullets = bulletLines.filter(l => {
      const t = l.trim().replace(/\*\*/g, '');
      return t.length > 60 && !methodSignals.test(t);
    });
    if (zAbsentBullets.length > 3) {
      fails.push(`Resume: ${zAbsentBullets.length} bullet(s) may lack method (Z) — no tool/technique signal: "${zAbsentBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push(`Resume: Z-presence OK — ${zAbsentBullets.length} bullets without explicit method signal (threshold: ≤3)`);
    }
  }

  // === COVER LETTER CHECKS ===
  if (fs.existsSync(clPath) && config.artifacts.cover_letter) {
    const cl = fs.readFileSync(clPath, 'utf-8');
    const clLines = cl.split('\n');

    // 1. Has date
    const hasDate = clLines.some(l => l.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Apr|Jan|Feb|Mar|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s/i));
    if (!hasDate) fails.push('Cover letter: missing date line');
    else passes.push('Cover letter: date present');

    // 2. Has "Dear Hiring"
    const hasSalutation = clLines.some(l => l.trim().startsWith('Dear '));
    if (!hasSalutation) fails.push('Cover letter: missing salutation (Dear Hiring Team)');
    else passes.push('Cover letter: salutation present');

    // 3. P1 doesn't open with "I"
    const dearIdx = clLines.findIndex(l => l.trim().startsWith('Dear '));
    if (dearIdx >= 0) {
      for (let i = dearIdx + 1; i < clLines.length; i++) {
        const t = clLines[i].trim();
        if (t === '') continue;
        if (t.startsWith('I ') || t.startsWith("I'm") || t.startsWith("I've")) {
          fails.push(`Cover letter: P1 opens with "${t.substring(0, 20)}..."`);
        } else {
          passes.push('Cover letter: P1 does not open with I');
        }
        break;
      }
    }

    // 4. Em dashes
    const clEm = clLines.filter(l => l.includes('—')).length;
    if (clEm > 0) fails.push(`Cover letter: ${clEm} em dashes found`);

    // 5. Configured links
    for (const link of config.contact.links) {
      if (!cl.includes(link.text)) fails.push(`Cover letter: missing configured ${link.label} link`);
    }

    // 6. CL word count — 250-400 words optimal (fix 8)
    // Count only body text (exclude header lines starting with # and address block)
    const bodyLines = clLines.filter(l => {
      const t = l.trim();
      return t.length > 0
        && !t.startsWith('#')
        && !t.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s/i)
        && !t.match(/^(Hiring Team|Dear )/)
        && !configuredContactValues(config).some(value => t.includes(value));
    });
    const clWordCount = bodyLines.join(' ').split(/\s+/).filter(w => w.length > 0).length;
    if (clWordCount < 200) fails.push(`Cover letter: too short (${clWordCount} body words — minimum 200; optimal 250-400)`);
    else if (clWordCount > 450) fails.push(`Cover letter: too long (${clWordCount} body words — maximum 400; trim weakest paragraph)`);
    else passes.push(`Cover letter: word count OK (${clWordCount} body words)`);

    // 7. CL soft-close ban
    const softClose = cl.includes('I look forward to') || cl.includes('Thank you for your consideration') || cl.includes('thank you for your consideration');
    if (softClose) fails.push('Cover letter: ends with soft close (banned — "I look forward to" / "Thank you for your consideration")');
    else passes.push('Cover letter: no soft close');

    // 8. Company name must appear in CL body (P3 "Why This Company" gate)
    // The company name should appear in body paragraphs, not just the address block.
    // Staged directories use opaque role IDs; evaluation metadata identifies the employer.
    // Legacy company/role directories remain supported when no evaluation metadata exists.
    let clCompany = company.replace(/^\[C\]\s*/, '').trim(); // strip [C] prefix for legacy contract dirs
    const evaluationPath = path.join(dir, 'evaluation.json');
    try {
      if (fs.existsSync(evaluationPath)) clCompany = JSON.parse(fs.readFileSync(evaluationPath, 'utf-8'))?.company;
      else if (path.relative(path.join(config.paths.output_root, 'roles'), path.dirname(dir)) === '') {
        throw new Error('Routed role storage requires posting company metadata.');
      }
      if (typeof clCompany !== 'string' || !/[\p{L}\p{N}]/u.test(clCompany) || /^(unknown|tbd|n\/a)$/i.test(clCompany.trim())) {
        throw new Error('A specific company name is required.');
      }
      clCompany = clCompany.trim();
    } catch {
      clCompany = null;
      fails.push('Cover letter: cannot verify company specificity — evaluation metadata must contain a valid company name, or legacy directories must identify the company when metadata is absent');
    }
    const dearLineIdx = clLines.findIndex(l => l.trim().startsWith('Dear '));
    const clBodyText = clLines.slice(Math.max(0, dearLineIdx)).join(' ');
    if (clCompany && !clBodyText.toLowerCase().includes(clCompany.toLowerCase())) {
      fails.push(`Cover letter: company name "${clCompany}" not found in body — P3 may be generic (WebSearch was likely skipped)`);
    } else if (clCompany) {
      passes.push(`Cover letter: company name "${clCompany}" present in body`);
    }
  } else if (fs.existsSync(clPath)) {
    passes.push('Cover letter checks skipped: artifacts.cover_letter is disabled');
  }

  // === REPORT ===
  console.log(`\n=== ${label} ===`);
  if (fails.length === 0) {
    console.log(`  ✓ ALL CHECKS PASSED (${passes.length} checks)`);
  } else {
    for (const f of fails) console.log(`  ✗ FAIL: ${f}`);
    for (const p of passes) console.log(`  ✓ ${p}`);
  }
  console.log(`  Result: ${fails.length} failures, ${passes.length} passes`);

  totalFails += fails.length;
  totalPasses += passes.length;
  return fails.length;
}

export function listRoleDirectories(config) {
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
  const config = loadCandidateConfig(PROJECT_ROOT, { requireCv: true });
  const args = RUNTIME.args;
  if (args[0] === '--all') {
    for (const dir of listRoleDirectories(config)) {
      if (fs.existsSync(path.join(dir, 'resume.md'))) verifyResumeDirectory(dir, config);
    }
    console.log(`\n=== TOTAL: ${totalFails} failures, ${totalPasses} passes ===`);
    if (totalFails > 0) process.exit(1);
  } else if (args[0]) {
    const dir = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, args[0]),
      'Role output directory',
    );
    const failures = verifyResumeDirectory(dir, config);
    if (failures > 0) process.exit(1);
  } else {
    console.log('Usage: node verify-resume.mjs --all | <dir>');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
