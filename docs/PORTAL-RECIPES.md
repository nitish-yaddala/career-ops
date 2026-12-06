# Add a public job portal

Built-in sources and configured company ATS boards still use the existing
[job-scan configuration](JOB-SCAN.md). Use a portal recipe for a board or feed
with its own public URL. Each profile has its own portal list and recipes.

```sh
npm run career-ops -- portal add example --profile alex --url https://jobs.example.org/careers --company "Example"
npm run career-ops -- portal learn example --profile alex
npm run career-ops -- portal test example --profile alex
npm run career-ops -- portal list --profile alex
node job-scan.mjs scan --profile alex --dry-run
node job-scan.mjs scan --profile alex
```

Use your actual portal URL in place of the example. Add registers a manual link
without visiting the site. Learn probes for a documented Greenhouse board, an
RSS/Atom feed or a page containing Schema.org JobPosting data. It must find at
least one current job with a usable link before saving a recipe. Test probes an
existing recipe and shows up to three listings. Scans use the saved recipe
directly and queue matching roles for the ordinary evaluation workflow.

If jobs link to a separate publisher, declare its exact public hostname with
`--job-host jobs.example.org` when adding the portal. Greenhouse's common board
hosts are recognized for its own documented API. A feed that sends jobs to many
unrelated hosts is better handled with an existing adapter or with manual links.

## Other public layouts

Use the `portal-learning` skill in your agent session. Give it the exact public
portal URL and profile. It can inspect the public listing structure and prepare
a small JSON mapping within that profile for the CLI to verify. Declare the
list, title and job URL fields, and optionally the employer, location and date
fields. For example, an API returning an object with a `jobs` array can use:

```json
{
  "kind": "json",
  "items": "jobs",
  "fields": {
    "title": "title",
    "url": "url",
    "company": "employer.name",
    "location": "location.label",
    "date": "published"
  },
  "next": "pagination.next",
  "max_pages": 3
}
```

Use `"$"` when the root is the listing array. If there is a single page, omit
`next` and `max_pages`. For plain HTML, the card and field values are basic CSS
selectors. Use a field selector that points to a link element for `url`.

```json
{
  "kind": "html",
  "card": ".job-card",
  "fields": { "title": "h2", "url": "a.details", "location": ".location" },
  "next": "a.next",
  "max_pages": 3
}
```

Save a candidate mapping within the workspace, for example
`inputs/example-recipe.json`, then run:

```sh
npm run career-ops -- portal learn example --profile alex --recipe inputs/example-recipe.json
```

Recipes are data. The scanner makes bounded HTTPS GET requests, checks crawl
rules, and follows approved same-origin pagination up to five pages. It saves
the mapping and test metadata, plus ordinary job links and scan history during
a scan. It does not persist page bodies, run site JavaScript, accept executable
recipe code or use portal credentials. A page that requires login, a challenge,
or a different allowed approach stays manual. Register a direct feed or API URL
when the public listing page otherwise redirects or requires browser code.

Use `portal disable` to pause a custom source, `portal enable` to restore it, or
`portal manual` to keep the link and clear the saved recipe. If a scan reports an
HTTP error or a changed listing layout, test the recipe and use learn to check
and save a correction. A failed probe leaves the previous recipe intact.
Use `portal update` to change the URL, company or job hostname. A destination
change returns the portal to manual until you test and save a new recipe.
Profile portal exclusions can also include the source ID `portal-<id>`.
