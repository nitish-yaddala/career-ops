import { getMasterResumeStatus } from './master-resume.mjs';
import {
  existsSync,
  readFileSync,
  readdirSync,
  realpathSync,
  statSync,
} from 'fs';
import {
  dirname,
  isAbsolute,
  join,
  relative,
  resolve,
  sep,
  win32,
} from 'path';
import yaml from 'js-yaml';

const PLACEHOLDER_NAMES = new Set(['Your Name']);
const PLACEHOLDER_EMAILS = new Set(['you@example.com']);
const DOCUMENT_TOP_LEVEL_KEYS = new Set([
  'schema_version',
  'paths',
  'artifacts',
  'evidence',
  'presentation',
]);
const DOCUMENT_PATH_KEYS = new Set(['output_root', 'staging_root', 'interview_root']);
const DOCUMENT_ARTIFACT_KEYS = new Set(['pdf', 'docx', 'cover_letter']);
const DOCUMENT_EVIDENCE_KEYS = new Set(['enabled', 'title', 'source_path']);
const DOCUMENT_PRESENTATION_KEYS = new Set(['header_location']);
const FORBIDDEN_EXECUTION_KEYS = new Set([
  'arg',
  'args',
  'argument',
  'arguments',
  'command',
  'commands',
  'executable',
  'hook',
  'hooks',
  'script',
  'scripts',
  'shell',
]);
const HEADER_LOCATIONS = new Set(['candidate', 'target', 'omit']);
const EVIDENCE_ENABLED_VALUES = new Set([true, false, 'auto']);
const GENERIC_HEADINGS = new Set([
  'career history',
  'employment',
  'employment history',
  'experience',
  'professional experience',
  'selected experience',
  'work experience',
  'work history',
]);
const ROLE_WORDS = /\b(accountant|administrator|analyst|architect|attorney|consultant|coordinator|designer|developer|director|doctor|editor|engineer|executive|instructor|lead|manager|marketer|nurse|officer|operations|physician|product|recruiter|researcher|sales|scientist|security|specialist|support|teacher|technician|writer)\b/i;
const EXPLICIT_EMPLOYER_LINE = /^(?:[-*]\s*)?(?:company|employer|organization)\s*:\s*(.+)$/i;
const MONTH_NAME = '(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
const EMPLOYMENT_DATE_RANGE = new RegExp(
  `^(?:${MONTH_NAME}\\.?\\s+)?(?:19|20)\\d{2}\\s*[-–—]\\s*(?:present|current|(?:${MONTH_NAME}\\.?\\s+)?(?:19|20)\\d{2})$`,
  'i',
);

export class CandidateConfigError extends Error {
  constructor(message, details = []) {
    super(message);
    this.name = 'CandidateConfigError';
    this.details = details;
  }
}

function isObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isNonEmptyString(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.some(isNonEmptyString);
}

function trimmed(value) {
  return isNonEmptyString(value) ? value.trim() : '';
}

function uniqueStrings(values) {
  const seen = new Set();
  const result = [];
  for (const value of values) {
    const normalized = trimmed(value);
    const key = normalized.toLocaleLowerCase();
    if (!normalized || seen.has(key)) continue;
    seen.add(key);
    result.push(normalized);
  }
  return result;
}

function unknownKeys(value, allowed, prefix, errors) {
  if (!isObject(value)) return;
  for (const key of Object.keys(value)) {
    if (!allowed.has(key)) errors.push(`${prefix}.${key} is not a supported setting.`);
  }
}

function findExecutionKeys(value, prefix = 'documents', matches = []) {
  if (Array.isArray(value)) {
    value.forEach((item, index) => findExecutionKeys(item, `${prefix}[${index}]`, matches));
    return matches;
  }
  if (!isObject(value)) return matches;

  for (const [key, nested] of Object.entries(value)) {
    const path = `${prefix}.${key}`;
    if (FORBIDDEN_EXECUTION_KEYS.has(key.toLocaleLowerCase())) matches.push(path);
    findExecutionKeys(nested, path, matches);
  }
  return matches;
}

function portablePathError(value, label) {
  if (!isNonEmptyString(value)) return `${label} must be a non-empty project-relative path.`;

  const raw = value.trim();
  const normalized = raw.replaceAll('\\', '/');
  if (
    raw.includes('\0')
    || isAbsolute(raw)
    || win32.isAbsolute(raw)
    || /^[A-Za-z]:/.test(raw)
    || normalized.startsWith('//')
  ) {
    return `${label} must be project-relative, not absolute.`;
  }

  const segments = normalized.split('/').filter(segment => segment && segment !== '.');
  if (segments.length === 0 || segments.includes('..')) {
    return `${label} must stay inside the project and cannot contain "..".`;
  }
  if (segments[0].toLocaleLowerCase() === '.git') {
    return `${label} cannot write inside .git.`;
  }
  return null;
}

function pathIsInside(root, candidate) {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel));
}

function nearestExistingPath(path) {
  let current = path;
  while (!existsSync(current)) {
    const parent = dirname(current);
    if (parent === current) break;
    current = parent;
  }
  return current;
}

function normalizeUrl(value) {
  const url = trimmed(value);
  if (!url) return '';
  if (/^https?:\/\//i.test(url)) return url;
  if (/^[a-z][a-z\d+.-]*:/i.test(url)) return '';
  return `https://${url.replace(/^\/+/, '')}`;
}

function candidateLocation(profile) {
  const direct = trimmed(profile?.candidate?.location);
  if (direct) return direct;
  return uniqueStrings([profile?.location?.city, profile?.location?.country]).join(', ');
}

function targetLocation(profile) {
  const targets = Array.isArray(profile?.search_preferences?.target_locations)
    ? profile.search_preferences.target_locations
    : [];
  return uniqueStrings(targets)[0] || '';
}

function evidenceHasContent(content) {
  const withoutComments = content.replace(/<!--[\s\S]*?-->/g, '');
  return withoutComments
    .split(/\r?\n/)
    .map(line => line.trim())
    .filter(line => line && !line.startsWith('#'))
    .join('')
    .length > 0;
}

function cleanMarkdown(value) {
  return value
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/[*_`]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanEmployer(value) {
  return cleanMarkdown(value)
    .replace(/\s+\((?:19|20)\d{2}[^)]*\)\s*$/i, '')
    .replace(/\s+(?:19|20)\d{2}\s*[-–—]\s*(?:present|current|(?:19|20)\d{2})\s*$/i, '')
    .replace(/[,:;|\-–—]+$/g, '')
    .trim();
}

function plausibleEmployer(value) {
  const cleaned = cleanEmployer(value);
  if (!cleaned || cleaned.length > 120) return '';
  if (GENERIC_HEADINGS.has(cleaned.toLocaleLowerCase())) return '';
  if (/^(present|current|skills?|education|projects?|certifications?|summary)$/i.test(cleaned)) {
    return '';
  }
  if (EMPLOYMENT_DATE_RANGE.test(cleaned)) return '';
  if (/^(?:19|20)\d{2}(?:\s*[-–—]\s*(?:present|current|(?:19|20)\d{2}))?$/i.test(cleaned)) {
    return '';
  }
  return cleaned;
}

function employerFromCompoundHeading(value) {
  const cleaned = cleanMarkdown(value);
  const atMatch = cleaned.match(/^(.+?)\s+at\s+(.+)$/i);
  if (atMatch) return plausibleEmployer(atMatch[2]);

  const parts = cleaned.split(/\s+(?:\||•|·|-+|[–—])\s+/).map(cleanEmployer).filter(Boolean);
  if (parts.length < 2) return '';
  const [first, second] = parts;
  const firstLooksLikeRole = ROLE_WORDS.test(first);
  const secondLooksLikeRole = ROLE_WORDS.test(second);
  if (firstLooksLikeRole && !secondLooksLikeRole) return plausibleEmployer(second);
  return plausibleEmployer(first);
}

function primaryEmployer(value) {
  const cleaned = cleanEmployer(value);
  const scoped = cleaned.split(/\s+(?:---+|[—–])\s+/)[0]?.trim();
  return plausibleEmployer(scoped || cleaned);
}

function isSectionLabel(value) {
  const normalized = cleanMarkdown(value).toLocaleLowerCase();
  if (!normalized) return false;
  if (GENERIC_HEADINGS.has(normalized)) return true;
  return /^(?:professional summary|summary|profile|objective|core competencies|skills|technical skills|projects|selected projects|education|certifications?|credentials?|training|publications?|awards?|volunteer(?:ing)?|community|languages?|references)\b/.test(normalized);
}

export function readYamlFile(path) {
  try {
    const value = yaml.load(readFileSync(path, 'utf8'));
    return { value, error: null };
  } catch (error) {
    return { value: null, error: error.message };
  }
}

export function validateProfile(profile) {
  const errors = [];
  const warnings = [];

  if (!isObject(profile)) {
    return { valid: false, errors: ['Profile must be a YAML object.'], warnings };
  }

  const candidate = isObject(profile.candidate) ? profile.candidate : {};
  const fullName = candidate.full_name;
  if (!isNonEmptyString(fullName) || PLACEHOLDER_NAMES.has(fullName.trim())) {
    errors.push('candidate.full_name must contain the candidate name, not sample data.');
  }

  if (!isNonEmptyString(candidate.email)) {
    warnings.push('candidate.email is empty.');
  } else if (PLACEHOLDER_EMAILS.has(candidate.email.trim())) {
    errors.push('candidate.email still contains sample data.');
  }
  for (const key of ['full_name', 'email', 'phone', 'location', 'linkedin', 'portfolio_url', 'github']) {
    if (typeof candidate[key] === 'string' && /[\r\n]/.test(candidate[key])) {
      errors.push(`candidate.${key} must be a single-line value.`);
    }
  }
  for (const key of ['linkedin', 'portfolio_url', 'github']) {
    const value = trimmed(candidate[key]);
    if (value && /^[a-z][a-z\d+.-]*:/i.test(value) && !/^https?:\/\//i.test(value)) {
      errors.push(`candidate.${key} must use an http or https URL.`);
    }
  }
  const targetRoles = isObject(profile.target_roles) ? profile.target_roles : {};
  if (!nonEmptyStrings(targetRoles.primary)) {
    errors.push('target_roles.primary must contain at least one confirmed target role.');
  }

  const location = isObject(profile.location) ? profile.location : {};
  if (
    !isNonEmptyString(location.country)
    && !isNonEmptyString(candidate.location)
    && !nonEmptyStrings(profile.search_preferences?.target_locations)
  ) {
    warnings.push('No target country or candidate location is configured.');
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function validateDocumentsConfig(documents) {
  const errors = [];
  const warnings = [];

  if (!isObject(documents)) {
    return {
      valid: false,
      errors: ['Documents configuration must be a YAML object.'],
      warnings,
    };
  }

  const executionKeys = findExecutionKeys(documents);
  if (executionKeys.length > 0) {
    errors.push(`Documents configuration cannot contain executable settings: ${executionKeys.join(', ')}.`);
  }

  unknownKeys(documents, DOCUMENT_TOP_LEVEL_KEYS, 'documents', errors);
  if (documents.schema_version !== 1) errors.push('schema_version must be 1.');

  const paths = isObject(documents.paths) ? documents.paths : {};
  if (!isObject(documents.paths)) errors.push('paths must be a YAML object.');
  unknownKeys(paths, DOCUMENT_PATH_KEYS, 'paths', errors);
  for (const key of DOCUMENT_PATH_KEYS) {
    const error = portablePathError(paths[key], `paths.${key}`);
    if (error) errors.push(error);
  }

  const artifacts = isObject(documents.artifacts) ? documents.artifacts : {};
  if (!isObject(documents.artifacts)) errors.push('artifacts must be a YAML object.');
  unknownKeys(artifacts, DOCUMENT_ARTIFACT_KEYS, 'artifacts', errors);
  for (const key of DOCUMENT_ARTIFACT_KEYS) {
    if (typeof artifacts[key] !== 'boolean') errors.push(`artifacts.${key} must be true or false.`);
  }

  const evidence = isObject(documents.evidence) ? documents.evidence : {};
  if (!isObject(documents.evidence)) errors.push('evidence must be a YAML object.');
  unknownKeys(evidence, DOCUMENT_EVIDENCE_KEYS, 'evidence', errors);
  if (!EVIDENCE_ENABLED_VALUES.has(evidence.enabled)) {
    errors.push('evidence.enabled must be auto, true, or false.');
  }
  if (evidence.enabled !== false && !isNonEmptyString(evidence.title)) {
    errors.push('evidence.title must be a non-empty string unless evidence.enabled is false.');
  }
  const evidencePathError = portablePathError(evidence.source_path, 'evidence.source_path');
  if (evidencePathError) errors.push(evidencePathError);

  const presentation = isObject(documents.presentation) ? documents.presentation : {};
  if (!isObject(documents.presentation)) errors.push('presentation must be a YAML object.');
  unknownKeys(presentation, DOCUMENT_PRESENTATION_KEYS, 'presentation', errors);
  if (!HEADER_LOCATIONS.has(presentation.header_location)) {
    errors.push('presentation.header_location must be candidate, target, or omit.');
  }

  if (Object.values(artifacts).every(value => value === false)) {
    warnings.push('All document artifacts are disabled; scanning remains available.');
  }

  return { valid: errors.length === 0, errors, warnings };
}

export function resolveProjectWritePath(root, configuredPath, label = 'Configured path') {
  const error = portablePathError(configuredPath, label);
  if (error) throw new CandidateConfigError(error, [error]);

  const projectRoot = resolve(root);
  if (!existsSync(projectRoot)) {
    throw new CandidateConfigError(`Project root does not exist: ${projectRoot}`);
  }

  const realRoot = realpathSync(projectRoot);
  const normalized = configuredPath.trim().replaceAll('\\', '/');
  const lexicalTarget = resolve(projectRoot, ...normalized.split('/'));
  if (!pathIsInside(projectRoot, lexicalTarget)) {
    throw new CandidateConfigError(`${label} resolves outside the project.`);
  }

  const existingAncestor = nearestExistingPath(lexicalTarget);
  const realAncestor = realpathSync(existingAncestor);
  if (!pathIsInside(realRoot, realAncestor)) {
    throw new CandidateConfigError(`${label} crosses a symlink outside the project.`);
  }

  const resolvedTarget = resolve(realAncestor, relative(existingAncestor, lexicalTarget));
  if (!pathIsInside(realRoot, resolvedTarget)) {
    throw new CandidateConfigError(`${label} resolves outside the project.`);
  }
  return resolvedTarget;
}

export function resolveContainedPath(root, candidatePath, label = 'Path') {
  if (!isNonEmptyString(candidatePath)) {
    throw new CandidateConfigError(`${label} must be a non-empty path.`);
  }

  const lexicalRoot = resolve(root);
  const lexicalTarget = resolve(candidatePath);
  if (!pathIsInside(lexicalRoot, lexicalTarget)) {
    throw new CandidateConfigError(`${label} must stay inside ${lexicalRoot}.`);
  }

  const rootAncestor = nearestExistingPath(lexicalRoot);
  const realRootAncestor = realpathSync(rootAncestor);
  const canonicalRoot = resolve(realRootAncestor, relative(rootAncestor, lexicalRoot));

  const targetAncestor = nearestExistingPath(lexicalTarget);
  const realTargetAncestor = realpathSync(targetAncestor);
  const canonicalTarget = resolve(
    realTargetAncestor,
    relative(targetAncestor, lexicalTarget),
  );
  if (!pathIsInside(canonicalRoot, canonicalTarget)) {
    throw new CandidateConfigError(`${label} crosses a symlink outside ${lexicalRoot}.`);
  }

  if (existsSync(lexicalTarget)) {
    const realTarget = realpathSync(lexicalTarget);
    if (!pathIsInside(canonicalRoot, realTarget)) {
      throw new CandidateConfigError(`${label} crosses a symlink outside ${lexicalRoot}.`);
    }
    return realTarget;
  }

  return canonicalTarget;
}

export function normalizeContact(profile) {
  const candidate = isObject(profile?.candidate) ? profile.candidate : {};
  const links = [
    ['LinkedIn', candidate.linkedin],
    ['Portfolio', candidate.portfolio_url],
    ['GitHub', candidate.github],
  ]
    .map(([label, value]) => {
      const href = normalizeUrl(value);
      return href ? { label, href, text: trimmed(value) } : null;
    })
    .filter(Boolean);

  return {
    full_name: trimmed(candidate.full_name),
    email: trimmed(candidate.email),
    phone: trimmed(candidate.phone),
    candidate_location: candidateLocation(profile),
    linkedin: normalizeUrl(candidate.linkedin),
    portfolio_url: normalizeUrl(candidate.portfolio_url),
    github: normalizeUrl(candidate.github),
    links,
  };
}

export function buildHeaderData(profile, documents) {
  const contact = normalizeContact(profile);
  const locationPreference = documents?.presentation?.header_location;
  const location = locationPreference === 'target'
    ? targetLocation(profile)
    : locationPreference === 'omit'
      ? ''
      : contact.candidate_location;

  return {
    name: contact.full_name,
    email: contact.email,
    phone: contact.phone,
    location,
    location_source: locationPreference,
    links: contact.links,
    items: [
      contact.email,
      contact.phone,
      location,
      ...contact.links.map(link => link.text),
    ].filter(Boolean),
  };
}

export function deriveExpectedEmployerNames(cvContent) {
  if (typeof cvContent !== 'string' || !cvContent.trim()) return [];

  const lines = cvContent.split(/\r?\n/);
  const employers = [];
  let experienceLevel = null;
  let inBoldExperienceSection = false;

  function add(value) {
    const employer = plausibleEmployer(value);
    if (employer) employers.push(employer);
  }

  for (let index = 0; index < lines.length; index++) {
    const line = lines[index].trim();
    const explicit = line.match(EXPLICIT_EMPLOYER_LINE);
    if (explicit) add(explicit[1]);

    const boldLabel = line.match(/^\*\*([^*]+)\*\*(.*)$/);
    if (boldLabel && isSectionLabel(boldLabel[1]) && !boldLabel[2].trim()) {
      inBoldExperienceSection = /\b(experience|employment|work history|career history)\b/i
        .test(cleanMarkdown(boldLabel[1]));
      continue;
    }
    if (inBoldExperienceSection && boldLabel && !line.startsWith('- ')) {
      const employer = primaryEmployer(boldLabel[1]);
      if (employer) add(employer);
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = heading[1].length;
      const title = cleanMarkdown(heading[2]);
      if (GENERIC_HEADINGS.has(title.toLocaleLowerCase())) {
        experienceLevel = level;
        inBoldExperienceSection = false;
        continue;
      }
      if (experienceLevel !== null && level <= experienceLevel) {
        experienceLevel = null;
      } else if (experienceLevel !== null) {
        const following = lines.slice(index + 1);
        const nextHeading = following.findIndex(candidate => /^#{1,6}\s+/.test(candidate.trim()));
        const body = following.slice(0, nextHeading < 0 ? undefined : nextHeading);
        // Structured records declare their employer separately from the role heading.
        if (body.some(candidate => EXPLICIT_EMPLOYER_LINE.test(candidate.trim()))) continue;
        const compound = employerFromCompoundHeading(title);
        if (compound) {
          add(compound);
        } else {
          const next = lines.slice(index + 1).find(candidate => candidate.trim()) || '';
          if (ROLE_WORDS.test(cleanMarkdown(next))) add(title);
        }
      }
    }

    if (experienceLevel !== null) {
      const boldCompound = line.match(/^\*\*([^*]+)\*\*/);
      if (boldCompound) {
        const value = cleanMarkdown(boldCompound[1]);
        const compound = /\s+---+\s+/.test(value)
          ? primaryEmployer(value)
          : ROLE_WORDS.test(value)
            ? employerFromCompoundHeading(value)
            : '';
        if (compound) add(compound);
      }
      const boldEmployer = line.match(/^\*\*([^*]+)\*\*\s*(?:\||•|·|[-–—])\s*(.+)$/);
      if (boldEmployer && ROLE_WORDS.test(cleanMarkdown(boldEmployer[2]))) add(boldEmployer[1]);
    }
  }

  return uniqueStrings(employers);
}

export function assessDocumentReadiness(profile, documents, { root } = {}) {
  const errors = [];
  const warnings = [];
  const profileValidation = validateProfile(profile);
  const documentValidation = validateDocumentsConfig(documents);
  const requestedArtifacts = DOCUMENT_ARTIFACT_KEYS.size > 0 && isObject(documents?.artifacts)
    ? [...DOCUMENT_ARTIFACT_KEYS].filter(key => documents.artifacts[key] === true)
    : [];

  if (!profileValidation.valid) {
    errors.push(...profileValidation.errors);
  }
  if (!documentValidation.valid) {
    errors.push(...documentValidation.errors);
  }

  const contact = normalizeContact(profile);
  if (requestedArtifacts.length > 0 && !contact.email && !contact.phone) {
    errors.push(
      `Add candidate.email or candidate.phone to config/profile.yml before generating ${requestedArtifacts.join(', ')}.`,
    );
  }

  let evidence = {
    enabled: documents?.evidence?.enabled,
    title: trimmed(documents?.evidence?.title),
    source_path: trimmed(documents?.evidence?.source_path),
    resolved_source_path: '',
    available: false,
    include: false,
  };

  if (root && documentValidation.valid) {
    try {
      const sourcePath = resolveProjectWritePath(
        root,
        documents.evidence.source_path,
        'evidence.source_path',
      );
      const available = existsSync(sourcePath)
        && statSync(sourcePath).isFile()
        && evidenceHasContent(readFileSync(sourcePath, 'utf8'));
      evidence = {
        ...evidence,
        resolved_source_path: sourcePath,
        available,
        include: documents.evidence.enabled === true
          || (documents.evidence.enabled === 'auto' && available),
      };
      if (documents.evidence.enabled === true && !available) {
        errors.push(
          `Populate ${documents.evidence.source_path} with factual evidence or set evidence.enabled to auto or false.`,
        );
      } else if (documents.evidence.enabled === 'auto' && !available) {
        warnings.push(`Evidence section will stay off until ${documents.evidence.source_path} has factual entries.`);
      }
    } catch (error) {
      errors.push(error.message);
    }
  }

  return {
    valid: errors.length === 0,
    requested_artifacts: requestedArtifacts,
    errors: uniqueStrings(errors),
    warnings: uniqueStrings([...profileValidation.warnings, ...documentValidation.warnings, ...warnings]),
    evidence,
  };
}

export function assertCandidateMasterReady(config) {
  if(config.role_type === 'UNKNOWN') throw new CandidateConfigError('Role type UNKNOWN must be resolved before generating or verifying documents.');
  const master = getMasterResumeStatus(config.root);
  if (!master.ready) throw new CandidateConfigError(`Confirmed master resume is not ready: ${master.errors.join(' ')}`, master.errors);
  return master;
}

export function assertCandidateArtifactDirectory(config, directory) {
  const selected = resolveContainedPath(config.paths.output_root,directory,'Role output directory');
  if(!existsSync(selected)||!statSync(selected).isDirectory()) throw new CandidateConfigError(`Role output directory does not exist: ${selected}`);
  for(const name of readdirSync(selected)) resolveContainedPath(selected,join(selected,name),'Role artifact');
  return selected;
}

export function assertArtifactReady(config, artifact) {
  assertCandidateMasterReady(config);
  if (!DOCUMENT_ARTIFACT_KEYS.has(artifact)) {
    throw new CandidateConfigError(`Unknown artifact: ${artifact}.`);
  }
  if (config.artifacts[artifact] !== true) {
    throw new CandidateConfigError(`Artifact ${artifact} is disabled in config/documents.yml.`);
  }
  if (!config.document_readiness.valid) {
    throw new CandidateConfigError(
      `Cannot generate ${artifact}: ${config.document_readiness.errors.join(' ')}`,
      config.document_readiness.errors,
    );
  }
  return config;
}

export function loadCandidateConfig(root = process.cwd(), options = {}) {
  const projectRoot = resolve(root);
  const profilePath = join(projectRoot, 'config', 'profile.yml');
  const documentsPath = join(projectRoot, 'config', 'documents.yml');
  resolveContainedPath(projectRoot,profilePath,'Candidate profile');
  resolveContainedPath(projectRoot,documentsPath,'Document configuration');

  if (!existsSync(profilePath)) {
    throw new CandidateConfigError('Missing private candidate profile: config/profile.yml.');
  }
  if (!existsSync(documentsPath)) {
    throw new CandidateConfigError('Missing private document configuration: config/documents.yml.');
  }

  const profileResult = readYamlFile(profilePath);
  if (profileResult.error) {
    throw new CandidateConfigError(`Invalid config/profile.yml: ${profileResult.error}`);
  }
  const documentsResult = readYamlFile(documentsPath);
  if (documentsResult.error) {
    throw new CandidateConfigError(`Invalid config/documents.yml: ${documentsResult.error}`);
  }

  const profileValidation = validateProfile(profileResult.value);
  const documentValidation = validateDocumentsConfig(documentsResult.value);
  const errors = [
    ...profileValidation.errors.map(error => `profile: ${error}`),
    ...documentValidation.errors.map(error => `documents: ${error}`),
  ];
  if (errors.length > 0) {
    throw new CandidateConfigError(`Candidate configuration is not valid: ${errors.join(' ')}`, errors);
  }

  const profile = profileResult.value;
  const documents = documentsResult.value;
  const paths = {
    output_root: resolveProjectWritePath(projectRoot, documents.paths.output_root, 'paths.output_root'),
    staging_root: resolveProjectWritePath(projectRoot, documents.paths.staging_root, 'paths.staging_root'),
    interview_root: resolveProjectWritePath(projectRoot, documents.paths.interview_root, 'paths.interview_root'),
  };
  const cvPath = join(projectRoot, 'cv.md');
  resolveContainedPath(projectRoot,cvPath,'Factual resume');
  const cvPresent = existsSync(cvPath) && statSync(cvPath).isFile();
  if (options.requireCv && !cvPresent) {
    throw new CandidateConfigError('Missing private factual resume: cv.md.');
  }

  const documentReadiness = assessDocumentReadiness(profile, documents, { root: projectRoot });
  const master = getMasterResumeStatus(projectRoot);
  if ((options.requireCv || options.artifact) && !master.ready) {
    throw new CandidateConfigError(`Confirmed master resume is not ready: ${master.errors.join(' ')}`, master.errors);
  }
  const result = {
    root: realpathSync(projectRoot),
    master,
    profile,
    documents,
    contact: normalizeContact(profile),
    header: buildHeaderData(profile, documents),
    paths,
    artifacts: {
      pdf: documents.artifacts.pdf,
      docx: documents.artifacts.docx,
      cover_letter: documents.artifacts.cover_letter,
    },
    evidence: documentReadiness.evidence,
    cv: {
      path: cvPath,
      present: cvPresent,
      expected_employers: cvPresent
        ? deriveExpectedEmployerNames(readFileSync(cvPath, 'utf8'))
        : [],
    },
    warnings: documentReadiness.warnings,
    document_readiness: documentReadiness,
  };

  if (options.artifact) assertArtifactReady(result, options.artifact);
  return result;
}
