# Security Policy

## Reporting a vulnerability

Do not publish an unpatched vulnerability or include candidate data,
credentials, tokens, private URLs, or raw diagnostic logs in a report. Contact
the person who supplied this bundle through a trusted private channel.

If the issue is reproducible in unchanged upstream code, follow the disclosure
policy for [santifer/career-ops](https://github.com/santifer/career-ops).
Clearly state that this bundle is a modified derivative.

## Scope

Security-sensitive surfaces in this portable bundle include:

- Node.js scripts: command injection, path traversal, and unsafe network access;
- templates and renderers: generated-document injection or local file access;
- configuration handling: personal-data or credential exposure;
- scanner adapters: requests to unexpected hosts or unintended data transfer;
- export tooling: inclusion of private or unlisted files.

The bundle has no hosted service. Dependency vulnerabilities should also be
reported to the affected dependency's maintainers.
