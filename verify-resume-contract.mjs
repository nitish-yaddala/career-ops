#!/usr/bin/env node
import { assertCandidateMasterReady, assertCandidateArtifactDirectory } from './lib/candidate-config.mjs';
import { runtimeContext, lockRuntime, childEnvironment, workspaceFile } from './lib/runtime-context.mjs';
/**
 * verify-resume-contract.mjs — Post-generation verification for CONTRACT resumes
 * Contract-specific: summary=bullet list, BV 12-15 bullets, Environment lines, [C] prefix.
 *
 * Usage:
 *   node verify-resume-contract.mjs <dir>        # verify one directory
 *   node verify-resume-contract.mjs --all        # verify all [C] application dirs
 */
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  loadCandidateConfig,
  resolveContainedPath,
} from './lib/candidate-config.mjs';
import {
  extractExperienceEmployers,
  listRoleDirectories,
  unexpectedEmployers,
} from './verify-resume.mjs';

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

export function contractBulletRange(index) {
  return index === 0 ? { min: 12, max: 15 } : { min: 3, max: 6 };
}

export function verifyContractResumeDirectory(dir, config) {
  assertCandidateMasterReady(config);
  dir = assertCandidateArtifactDirectory(config, dir);
  const company = path.basename(path.dirname(dir));
  const role = path.basename(dir);
  const label = `${company}/${role}`;
  const isContract = config.role_type === 'CONTRACT' || (!config.role_type && /^\[C\](?:\s|$)/i.test(role));
  const fails = [];
  const passes = [];

  const resumePath = path.join(dir, 'resume.md');
  if (!fs.existsSync(resumePath)) fails.push('resume.md NOT FOUND');
  const clPath = path.join(dir, 'cover-letter.md');

  // === CONTRACT DIRECTORY CHECK ===
  if (isContract) passes.push(config.role_type === 'CONTRACT' ? 'Role type: confirmed CONTRACT routing' : 'Directory: [C] prefix on role folder present');
  else fails.push('Directory: missing [C] prefix on role folder for contract role');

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
    const em = lines.filter(l => l.includes('\u2014')).length;
    if (em > 0) fails.push(`Resume: ${em} em dashes (\u2014) found`);
    else passes.push('Resume: no em dashes');

    // 3. Markdown table syntax
    const mdTable = lines.filter(l => l.includes('|---')).length;
    if (mdTable > 0) fails.push(`Resume: ${mdTable} markdown table syntax (|---) in skills`);
    else passes.push('Resume: no markdown tables');

    // 3b. Backticks
    const backticks = lines.filter(l => l.includes('`') && !l.startsWith('#')).length;
    if (backticks > 0) fails.push(`Resume: ${backticks} lines with backticks found`);
    else passes.push('Resume: no backticks');

    // 4. Skills two-column grid + no bold in skills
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

    // 5. CONTRACT: Summary must be bullet list (not prose paragraph)
    const summaryStart = lines.findIndex(l => l.trim().match(/^## Summary/i));
    if (summaryStart >= 0) {
      let summaryBulletCount = 0;
      let boldInSummary = false;
      for (let i = summaryStart + 1; i < lines.length; i++) {
        if (lines[i].trim().startsWith('## ')) break;
        if (lines[i].trim().startsWith('- ')) summaryBulletCount++;
        if (lines[i].includes('**')) boldInSummary = true;
      }
      if (summaryBulletCount >= 10 && summaryBulletCount <= 15) {
        passes.push(`Resume: Summary is bullet list (${summaryBulletCount} bullets) -- contract requirement met`);
      } else if (summaryBulletCount > 0) {
        fails.push(`Resume: Summary has ${summaryBulletCount} bullets (contract requires 10-15)`);
      } else {
        fails.push('Resume: Summary is not a bullet list -- contract requires 10-15 impact-first bullets');
      }
      if (boldInSummary) fails.push('Resume: bold in summary (banned)');
      else passes.push('Resume: no bold in summary');
    } else {
      fails.push('Resume: ## Summary section missing');
    }

    // 5c. Forbidden sections
    const hasCoreComp = lines.some(l => l.trim().match(/^## CORE COMPETENCIES/i));
    if (hasCoreComp) fails.push('Resume: ## CORE COMPETENCIES section found (banned)');
    else passes.push('Resume: no CORE COMPETENCIES section');

    const hasIndepResearch = lines.some(l => l.trim().match(/^## Independent Research/i));
    if (hasIndepResearch) fails.push('Resume: ## Independent Research section found (banned)');
    else passes.push('Resume: no Independent Research section');

    // 5d. Configured evidence format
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
        if (lines[i].includes('\u00B7') && lines[i].includes('**')) {
          badNfFormat = true;
          break;
        }
      }
      if (badNfFormat) fails.push(`Resume: ${evidenceTitle} uses \u00B7 inline format (banned)`);
      else passes.push(`Resume: ${evidenceTitle} format OK`);
    }

    // 6. Configured optional links
    for (const link of config.contact.links) {
      if (!resume.includes(link.text)) fails.push(`Resume: missing configured ${link.label} link`);
      else passes.push(`Resume: configured ${link.label} link present`);
    }

    // 7. Contact line
    const contactValues = configuredContactValues(config);
    const contactLine = lines.find(line => (
      !line.startsWith('#')
      && contactValues.some(value => line.includes(value))
    ));
    if (!contactLine) {
      fails.push('Resume: contact line not found');
    } else {
      for (const value of contactValues) {
        if (!contactLine.includes(value)) fails.push(`Resume: contact line missing configured value "${value}"`);
      }
      if (contactValues.every(value => contactLine.includes(value))) {
        passes.push('Resume: contact line contains all configured values');
      }

      if (contactValues.length <= 1 || contactLine.includes('\u00B7')) passes.push('Resume: contact separator \u00B7 OK');
      else fails.push('Resume: contact line missing \u00B7 separator');
    }

    // 8. Employer whitelist — only check ### headers within Experience section
    const companyHeaders = extractExperienceEmployers(lines);
    const unknownEmployers = unexpectedEmployers(lines, config.cv.expected_employers);
    if (unknownEmployers.length > 0) {
      fails.push(`Resume: unknown employer(s) not in cv.md: ${unknownEmployers.join(', ')}`);
    } else if (companyHeaders.length > 0) {
      passes.push(`Resume: all ${companyHeaders.length} employer/institution names match cv.md`);
    }

    // 8b. Education formatting checks
    const eduStart = lines.findIndex(l => l.trim().match(/^## Education/i));
    if (eduStart >= 0) {
      for (let i = eduStart + 1; i < lines.length; i++) {
        const value = lines[i].trim();
        if (value.startsWith('## ')) break;
        if (value.startsWith('### ') && value.includes('|')) {
          fails.push(`Resume: education has location on line ${i + 1}`);
        }
        if (!value.startsWith('#') && /\b20\d{2}\b/.test(value)) {
          fails.push(`Resume: education has dates on line ${i + 1}`);
        }
      }
    }

    // 9. Bold keyword count
    const boldCount = bulletLines.filter(l => /\*\*[^*]+\*\*/.test(l)).length;
    if (boldCount < 7) fails.push(`Resume: only ${boldCount} bolded keywords in bullets (need 7+)`);
    else passes.push(`Resume: ${boldCount} bolded keywords in bullets`);

    // 9b. 6-second scan — first bullet under most recent engagement must have bold keyword
    const expStart = lines.findIndex(l => l.trim().match(/^## Experience/i));
    if (expStart >= 0) {
      let firstBullet = '';
      for (let i = expStart + 1; i < lines.length; i++) {
        if (lines[i].trim().startsWith('- ')) { firstBullet = lines[i].trim(); break; }
      }
      if (firstBullet && !/\*\*[^*]+\*\*/.test(firstBullet)) {
        fails.push('Resume: first bullet under most recent engagement has no bold keyword \u2014 6-second scan: primary signal invisible to screener');
      } else if (firstBullet) {
        passes.push('Resume: first bullet under most recent engagement has bold keyword (6-second scan OK)');
      }
    }

    // 9c. Banned verb openers
    const bannedVerbs = /^- (Performed|Conducted|Ran |Executed|Tested |Assessed|Reviewed |Analyzed|Identified |Authored |Supported )/i;
    const banned = bulletLines.filter(l => bannedVerbs.test(l.trim())).length;
    if (banned > 0) fails.push(`Resume: ${banned} banned verb openers`);
    else passes.push('Resume: no banned verbs');

    // 9d. "So what" audit — experience bullets only
    const outcomePattern = /\d+|%|\bcritical\b|\bhigh\b|\bcve\b|\bbounty\b|\bconfirm|\bmitigat|\bresolv|\bdiscover|\bbypasse|\bexposed\b|\bcompromis|\bescalat|\bimpacted\b|\beliminat|\bdelivered\b|\bdeliver\b|\bproduced\b|\bproduc|\bprevented\b|\bprevent|\breduced\b|\breduc|\bscanned\b|\bscann|\benabled\b|\bsupported\b|\bacceler|\bstreamlin|\bautomated\b|\bblock|\bdetected\b|\bdetect/i;
    const expSectionStart = lines.findIndex(l => l.trim().match(/^## Experience/i));
    const expSectionEnd = lines.findIndex((l, i) => i > (expSectionStart || 0) && l.trim().match(/^## (Education|Certifications|Projects|Skills|Publications)/i));
    const expBulletLines = [];
    if (expSectionStart >= 0) {
      const end = expSectionEnd >= 0 ? expSectionEnd : lines.length;
      for (let i = expSectionStart; i < end; i++) {
        if (lines[i].trim().startsWith('- ')) expBulletLines.push(lines[i]);
      }
    }
    const noOutcomeBullets = expBulletLines.filter(l => {
      const t = l.trim().replace(/\*\*/g, '');
      return !outcomePattern.test(t) && t.length > 50;
    });
    if (noOutcomeBullets.length > 2) {
      fails.push(`Resume: ${noOutcomeBullets.length} bullet(s) have no outcome signal (number/severity/result) \u2014 "so what" test failed on: "${noOutcomeBullets[0].trim().substring(0, 70)}..."`);
    } else {
      passes.push(`Resume: "so what" test OK \u2014 ${noOutcomeBullets.length} borderline bullet(s)`);
    }

    // 9e. Impact-first audit
    const activityFirstPattern = /^- (Created|Developed|Implemented|Wrote|Established|Deployed|Integrated|Managed|Coordinated|Helped|Assisted|Worked|Used|Leveraged|Applied|Performed|Configured|Maintained|Monitored|Participated|Contributed|Collaborated)\b/i;
    const activityFirstBullets = bulletLines.filter(l => {
      const t = l.trim();
      if (t.length < 60) return false;
      if (!activityFirstPattern.test(t)) return false;
      const first15 = t.split(/\s+/).slice(0, 15).join(' ');
      return !outcomePattern.test(first15);
    });
    if (activityFirstBullets.length > 2) {
      fails.push(`Resume: ${activityFirstBullets.length} bullet(s) open with activity verb and bury the impact`);
    } else {
      passes.push(`Resume: impact-first OK \u2014 ${activityFirstBullets.length} activity-first bullet(s) (threshold: \u22642)`);
    }

    // 9h. Consequence-first audit
    const discoveryOpenerPat = /^- (\*\*)?(Caught|Surfaced)\b/i;
    const specificCVSSPat = /\bHigh\s+\d+\.\d+|\bCritical\s+\d+\.\d+/i;
    const buriedSeverityBullets = bulletLines.filter(l => {
      const t = l.trim();
      return discoveryOpenerPat.test(t) && specificCVSSPat.test(t);
    });
    if (buriedSeverityBullets.length > 0) {
      fails.push(`Resume: ${buriedSeverityBullets.length} bullet(s) bury confirmed CVSS severity behind discovery opener`);
    } else {
      passes.push('Resume: consequence-first OK \u2014 no buried CVSS severity in Caught/Surfaced bullets');
    }

    // 9f. Passive voice
    const passivePattern = /\b(was|were|been)\s+(identified|confirmed|found|discovered|reported|surfaced|caught|flagged|noted|tested|reviewed|assessed|analyzed|conducted|performed|executed)\b/i;
    const passiveBullets = bulletLines.filter(l => passivePattern.test(l));
    if (passiveBullets.length > 0) fails.push(`Resume: ${passiveBullets.length} bullet(s) use passive voice`);
    else passes.push('Resume: no passive voice in bullets');

    // 9g. Vague quantifiers
    const vagueQuantPattern = /\b(multiple|several|various|a number of|many|numerous)\b/i;
    const vagueQuantBullets = bulletLines.filter(l => vagueQuantPattern.test(l));
    if (vagueQuantBullets.length > 0) fails.push(`Resume: ${vagueQuantBullets.length} bullet(s) use vague quantifiers`);
    else passes.push('Resume: no vague quantifiers in bullets');

    // 10. CONTRACT bullet counts per company — scoped to Experience and Projects sections only
    // Skip Education section headers (institutions with 0 bullets are expected)
    let currentCompany = '';
    let bulletCount = 0;
    let catCount = 0;
    let currentSection = '';
    const companyCounts = [];

    for (const line of lines) {
      const t = line.trim();
      if (t.startsWith('## ')) {
        if (currentCompany && bulletCount > 0) {
          companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
        }
        currentCompany = '';
        bulletCount = 0;
        catCount = 0;
        currentSection = t.slice(3).trim().toLowerCase();
      } else if (t.startsWith('### ') && (currentSection.startsWith('experience') || currentSection.startsWith('project'))) {
        if (currentCompany && bulletCount > 0) {
          companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
        }
        currentCompany = t.replace('### ', '');
        bulletCount = 0;
        catCount = 0;
      } else if (t.startsWith('**') && t.endsWith('**') && !t.startsWith('- ') && currentCompany) {
        catCount++;
      } else if (t.startsWith('- ') && currentCompany) {
        bulletCount++;
      }
    }
    if (currentCompany && bulletCount > 0) {
      companyCounts.push({ company: currentCompany, bullets: bulletCount, cats: catCount });
    }

    for (let index = 0; index < companyCounts.length; index++) {
      const cc = companyCounts[index];
      // Primary engagement retains the deeper 12-15 range; later engagements use 3-6.
      const { min, max } = contractBulletRange(index);
      if (cc.bullets < min) {
        fails.push(`Resume: ${cc.company} has only ${cc.bullets} bullets (contract min: ${min})`);
      } else if (cc.bullets > max) {
        fails.push(`Resume: ${cc.company} has ${cc.bullets} bullets (contract max: ${max})`);
      } else {
        passes.push(`Resume: ${cc.company} bullet count ${cc.bullets} in range [${min}-${max}]`);
      }
    }

    // 11. Z-presence heuristic — contract resumes have more bullets, threshold raised to 5
    const methodSignals = /\bvia\b|\busing\b|\bthrough\b|\bwith\b|\bby\b|burp|semgrep|nuclei|nmap|cloudwatch|splunk|datadog|terraform|ansible|pwntools|ghidra|idor|sqli|xss|ssrf|csrf|rce|lfi|ssti|jwt|iam|oauth|saml|sdk|api|cicd|ci\/cd|pipeline|scanner|script|rule|polic|query|regex|hook|plugin|playbook|trivy|grype|prowler|scoutsuite|checkov|tfsec|veracode|snyk|sonar|codeql|scp|scim|ldap|kube|ecr|s3|ec2|gke|aks|eks|siem|soar|edr|waf|sast|dast|iast|source.to.sink|taint|flow analysis|json|python|endpoint|manual|sink|orm|param|framework|enumerat|mtc|bloodhound|metasploit|openssl|docker|oscp|nmap|port|recon|exploit|chain|injection|bypass|escalat|payload|fuzz/i;
    const zAbsentBullets = bulletLines.filter(l => {
      const t = l.trim().replace(/\*\*/g, '');
      return t.length > 60 && !methodSignals.test(t);
    });
    if (zAbsentBullets.length > 5) {
      fails.push(`Resume: ${zAbsentBullets.length} bullet(s) may lack method (Z) \u2014 no tool/technique signal`);
    } else {
      passes.push(`Resume: Z-presence OK \u2014 ${zAbsentBullets.length} bullets without explicit method signal (threshold: \u22645)`);
    }

    // 11b. CONTRACT: Environment lines required per engagement (VMS parsing)
    let engCnt = 0, envCnt = 0;
    const expSecStart = lines.findIndex(l => l.trim().match(/^## Experience/i));
    const expSecEnd = lines.findIndex((l, i) => i > (expSecStart >= 0 ? expSecStart : 0) && l.trim().match(/^## (Education|Certifications|Projects|Publications)/i));
    for (let i = 0; i < lines.length; i++) {
      const et = lines[i].trim();
      if (et.startsWith('### ')) {
        const inExp = expSecStart >= 0 && i > expSecStart && (expSecEnd < 0 || i < expSecEnd);
        if (inExp) engCnt++;
      }
      const stripped = et.replace(/\*\*/g, '');
      if (/^(Environment|Tech Stack|Stack|Tools Used)\s*:/i.test(stripped)) envCnt++;
    }
    if (engCnt > 0) {
      if (envCnt === 0) fails.push('Resume: no Environment lines -- contract requires Environment: per engagement for VMS parsing');
      else if (envCnt < engCnt) fails.push('Resume: ' + envCnt + ' Environment line(s) for ' + engCnt + ' engagement(s) -- add to each');
      else passes.push('Resume: ' + envCnt + ' Environment line(s) -- VMS requirement met');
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

    // 2. Salutation
    const hasSalutation = clLines.some(l => l.trim().startsWith('Dear '));
    if (!hasSalutation) fails.push('Cover letter: missing salutation');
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

    // 4. Word count
    const bodyLines = clLines.filter(l => {
      const t = l.trim();
      return t.length > 0
        && !t.startsWith('#')
        && !t.match(/^(January|February|March|April|May|June|July|August|September|October|November|December|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)\s/i)
        && !t.match(/^(Hiring Team|Dear )/)
        && !configuredContactValues(config).some(value => t.includes(value));
    });
    const clWordCount = bodyLines.join(' ').split(/\s+/).filter(w => w.length > 0).length;
    if (clWordCount < 200) fails.push(`Cover letter: too short (${clWordCount} body words)`);
    else if (clWordCount > 450) fails.push(`Cover letter: too long (${clWordCount} body words)`);
    else passes.push(`Cover letter: word count OK (${clWordCount} body words)`);

    // 5. Soft-close ban
    const softClose = cl.includes('I look forward to') || cl.includes('Thank you for your consideration') || cl.includes('thank you for your consideration');
    if (softClose) fails.push('Cover letter: ends with soft close (banned)');
    else passes.push('Cover letter: no soft close');

    // 6. Company name in body
    const clCompany = company.replace(/^\[C\]\s*/, '').trim();
    const dearLineIdx = clLines.findIndex(l => l.trim().startsWith('Dear '));
    const clBodyText = clLines.slice(Math.max(0, dearLineIdx)).join(' ');
    if (clCompany && !clBodyText.toLowerCase().includes(clCompany.toLowerCase())) {
      fails.push(`Cover letter: company name "${clCompany}" not found in body \u2014 P3 may be generic (WebSearch was likely skipped)`);
    } else if (clCompany) {
      passes.push(`Cover letter: company name "${clCompany}" present in body`);
    }
  } else if (fs.existsSync(clPath)) {
    passes.push('Cover letter checks skipped: artifacts.cover_letter is disabled');
  }

  // === REPORT ===
  console.log(`\n=== ${label} [CONTRACT] ===`);
  if (fails.length === 0) {
    console.log(`  \u2713 ALL CHECKS PASSED (${passes.length} checks)`);
  } else {
    for (const f of fails) console.log(`  \u2717 FAIL: ${f}`);
    for (const p of passes) console.log(`  \u2713 ${p}`);
  }
  console.log(`  Result: ${fails.length} failures, ${passes.length} passes`);

  totalFails += fails.length;
  totalPasses += passes.length;
  return fails.length;
}

async function main() {
  const config = loadCandidateConfig(PROJECT_ROOT, { requireCv: true });
  const args = RUNTIME.args;
  if (args[0] === '--all') {
    for (const dir of listRoleDirectories(config)) {
      const role = path.basename(dir);
      if (!/^\[C\](?:\s|$)/i.test(role) || !fs.existsSync(path.join(dir, 'resume.md'))) continue;
      verifyContractResumeDirectory(dir, config);
    }
    console.log(`\n=== TOTAL: ${totalFails} failures, ${totalPasses} passes ===`);
    if (totalFails > 0) process.exit(1);
  } else if (args[0]) {
    const dir = resolveContainedPath(
      config.paths.output_root,
      path.resolve(RUNTIME.workspaceRoot, args[0]),
      'Role output directory',
    );
    const failures = verifyContractResumeDirectory(dir, config);
    if (failures > 0) process.exit(1);
  } else {
    console.log('Usage: node verify-resume-contract.mjs --all | <dir>');
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message || error);
    process.exit(1);
  });
}
