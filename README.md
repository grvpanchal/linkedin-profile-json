# linkedin-profile-json

A small CLI that takes a LinkedIn **profile URL**, runs an Automa-style
"Save to PDF" browser automation, and converts the resulting PDF into a
**structurally consistent JSON** — the same shape for every profile, so the
output is safe to feed into a database, search index, or downstream pipeline.

```
profile URL ──▶ [ Automa-style automation ] ──▶ profile.pdf ──▶ [ parser ] ──▶ profile.json
```

## Install

```bash
npm install
npm link        # optional: makes `linkedin-profile-json` / `lpj` available globally
```

Requires Node.js >= 18. `npm install` also downloads a Chromium build for
Puppeteer (used by the `fetch` command).

## Usage

### `fetch` — full pipeline (URL → PDF → JSON)

```bash
# Provide your LinkedIn session cookie so the automation can see the profile.
export LINKEDIN_LI_AT="<value of the li_at cookie from your browser>"

linkedin-profile-json fetch "https://www.linkedin.com/in/USERNAME/" \
  --out profile.json \
  --pdf profile.pdf
```

Options:

| Flag                 | Description                                             | Default        |
| -------------------- | ------------------------------------------------------- | -------------- |
| `-o, --out <file>`   | Output JSON path                                        | `profile.json` |
| `-p, --pdf <file>`   | Where to keep the intermediate PDF                      | `profile.pdf`  |
| `--li-at <cookie>`   | LinkedIn `li_at` session cookie (else `$LINKEDIN_LI_AT`)| —              |
| `--no-headless`      | Run the browser with a visible window                   | headless       |
| `--keep-raw`         | Keep the raw extracted text in the JSON output          | off            |

> **Authentication.** LinkedIn profiles are not publicly readable, so the
> automation authenticates using your own `li_at` session cookie. Copy it from
> your browser's dev-tools (Application → Cookies → `www.linkedin.com` →
> `li_at`). Use your own account and respect LinkedIn's Terms of Service.

### `convert` — offline (PDF → JSON)

If you already have a profile PDF (for example, one exported by the Automa
workflow below), convert it without launching a browser:

```bash
linkedin-profile-json convert profile.pdf --out profile.json
# or stream JSON to stdout:
linkedin-profile-json convert profile.pdf
```

## The Automa workflow

`examples/automa-workflow.json` is an importable [Automa](https://www.automa.site)
workflow that performs the exact "Save to PDF" step in the browser without any
code:

1. **trigger** → run manually
2. **new-tab** → open the profile URL (set `profileUrl` in the workflow variables)
3. **element-exists** → wait for the profile to render
4. **javascript-code** → scroll to the bottom and click every "see more" toggle
5. **save-page-as-pdf** → export the fully expanded page

Import it via Automa → Dashboard → Workflows → **Import**, then feed the saved
PDF into `linkedin-profile-json convert`. The `src/automation.js` module
implements the same five steps programmatically with Puppeteer for the `fetch`
command.

## Output schema

Every profile is normalized to this shape (defined in `src/schema.js`).
Missing scalars are `null`; missing collections are `[]` — **keys are never
dropped**, so the structure is identical across profiles.

```jsonc
{
  "schemaVersion": "1.0.0",
  "source":   { "profileUrl", "fetchedAt", "generator" },
  "basics":   { "name", "headline", "location", "summary", "connections", "followers" },
  "experience":     [ { "title", "company", "employmentType", "location", "startDate", "endDate", "duration", "description" } ],
  "education":      [ { "school", "degree", "fieldOfStudy", "startDate", "endDate", "grade", "description" } ],
  "skills":         [ "string" ],
  "certifications": [ { "name", "issuer", "issueDate", "expirationDate", "credentialId", "credentialUrl" } ],
  "languages":      [ { "language", "proficiency" } ],
  "projects":       [ { "name", "startDate", "endDate", "description" } ],
  "volunteer":      [ { "role", "organization", "cause", "startDate", "endDate", "description" } ],
  "honors":         [ { "title", "issuer", "date", "description" } ],
  "publications":   [ { "title", "publisher", "date", "description" } ],
  "raw":            { "text": null }
}
```

## Project layout

```
src/
  cli.js          # CLI entry point (fetch / convert commands)
  automation.js   # Puppeteer "Save to PDF" automation (Automa-style steps)
  pdfToText.js    # PDF -> plain text extraction
  parser.js       # text -> canonical JSON (section-header heuristics)
  schema.js       # canonical schema + normalization
examples/
  automa-workflow.json   # importable Automa workflow for the save-to-pdf step
test/
  parser.test.js  # parser unit tests (run with `npm test`)
```

## How parsing works

The parser is heuristic. It splits the extracted text on recognized LinkedIn
section headers (`Summary`, `Experience`, `Education`, `Top Skills`,
`Languages`, `Certifications`, `Honors-Awards`, `Projects`, `Volunteer`,
`Publications`), then parses each section's entries — detecting date ranges
like `January 2021 - Present (3 yrs 5 mos)` and splitting
`Master's degree, Computer Science` into degree + field of study. Because PDF
text extraction order can vary, treat the output as a high-quality first pass
and keep `--keep-raw` handy when debugging a profile that parses oddly.

## Testing

```bash
npm test
```

## License

MIT
