const INHERITED_KEYS = Object.freeze([
  'APPDATA',
  'COMSPEC',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'LANG',
  'LC_ALL',
  'LOCALAPPDATA',
  'PATH',
  'Path',
  'PATHEXT',
  'PLAYWRIGHT_BROWSERS_PATH',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'SYSTEMDRIVE',
  'SystemRoot',
  'SYSTEMROOT',
  'TEMP',
  'TMP',
  'TMPDIR',
  'TZ',
  'USERPROFILE',
  'WINDIR',
  'XDG_CACHE_HOME',
  'CAREER_OPS_PROFILE_ID',
  'CAREER_OPS_ENGINE_ROOT',
  'CAREER_OPS_WORKSPACE_ROOT',
  'CAREER_OPS_LOCK_TOKEN',
]);

export const JOB_SCAN_ENVIRONMENT_KEYS = Object.freeze([
  'JOB_SCAN_ACTIVE',
  'JOB_SCAN_SEARCHES_JSON',
  'JOB_SCAN_TITLE_FILTER_JSON',
  'JOB_SCAN_COMPANY_BLOCKLIST_JSON',
  'JOB_SCAN_DAYS',
  'JOB_SCAN_CONFIG_PATH',
]);

export function safeChildEnvironment(
  overrides = {},
  additionalKeys = [],
  source = process.env,
) {
  const keys = new Set([...INHERITED_KEYS, ...additionalKeys]);
  const inherited = Object.fromEntries(
    [...keys]
      .filter(key => typeof source[key] === 'string')
      .map(key => [key, source[key]]),
  );
  return { ...inherited, ...overrides };
}
