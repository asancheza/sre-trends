# sre-trends

A quieter radar for site reliability, infrastructure, and cloud.

A dark, keyboard-friendly dashboard inspired by focused productivity tools: discover
source-backed content, filter by platform and topic, save a reading list, inspect
the evidence, and research official ad libraries.

The public homepage uses an original, Linear-inspired visual style. The radar lives
at `#/app`, with direct links such as `#/app/weekly` and `#/app/ads`. Navigation uses
hash routes so refreshes work on static GitHub Pages without server rewrites.

## What works

| Source | Collection | Requirements |
| --- | --- | --- |
| Hacker News | Recent stories, points, comments, source links | Public Algolia API |
| YouTube | Topic searches ordered by views, then video statistics | `YOUTUBE_API_KEY` with YouTube Data API v3 enabled |
| X | Recent matching posts and available public metrics | `X_BEARER_TOKEN` with recent-search access; API reads may be billable |
| Reddit | Manual weekly-top links for r/sre, r/devops and r/kubernetes | No posts or metrics imported; no API credential required for links |
| LinkedIn, Instagram, TikTok | Clearly labeled manual research links | Platform sign-in or separate API approval may be required |
| Ads | Official Meta, Google, LinkedIn and TikTok library links | Research only; no ads or performance metrics are imported |

YouTube and X remain visibly **not configured** until credentials are supplied.
Sources that return errors are reported explicitly and make collection exit nonzero.
Missing optional credentials produce a **partial**, not complete, report when another
source succeeds. No working source means a failed run. Demo mode is always labeled
and never silently replaces real data.

## Local development

Requires Node.js 22+ and npm.

```sh
npm ci
npm run collect
npm run dev
```

Open the address printed by Vite. Public Hacker News collection needs no secrets.
The checked-in initial snapshot records its actual collection time; it does not
update automatically while the development server is running.

For YouTube and X, copy `.env.example` to `.env`, add your own credentials, then:

```sh
node --env-file=.env scripts/collect.mjs
```

Never put credentials in frontend code or in variables prefixed with `VITE_`.
The browser only loads `public/data/latest.json`; it cannot execute provider searches.
The reload button reloads that snapshot.

Edit `config.json` for topics, a 1–30 day window, selected sources, and the maximum
items retained per source. Searches are bounded: up to eight topics, 25 YouTube
search results per topic, 50 HN results per topic, and one 100-post X search.
Pagination is intentionally not exhaustive. YouTube quotas and X charges depend
on the account and API access in effect; there are no automatic paid retries.
X lookback is capped at seven days with a one-minute boundary allowance.

### Reddit research

The dashboard, generated reports and MCP response include Reddit weekly-top research
links (`researchLinks`), separate from connected sources and their rankings. The
Reddit block appears above the Discover feed and inside the Weekly digest document,
including on mobile, as well as on Sources & setup. Open
Reddit itself to view the current posts and counts. These links always cover Reddit's
week view, independently of the collector's configured lookback.

No Reddit user content or metrics are scraped, archived in Git, or included in
release assets. Automatic Reddit collection is **not implemented**: its Data API
requires approved access and OAuth, and deleted content must be removed from any
stored copies. Immutable public weekly snapshots cannot meet that deletion
requirement without a different storage and retention design.
See the [Reddit Data API rules](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki).

## Weekly GitHub Actions

`Weekly signal` runs **Monday at 08:17 UTC** and supports manual dispatch.
On the default branch, GitHub enables scheduled workflows once the workflow is
pushed. GitHub may delay scheduled runs, and public repositories can have schedules
disabled after inactivity.

1. Add repository Actions secrets `YOUTUBE_API_KEY` and/or `X_BEARER_TOKEN` if needed.
2. Open **Actions → Weekly signal → Run workflow** to collect immediately.
3. Read the run's **Summary** and download the report artifact.
4. Open **Releases** for durable weekly JSON, Markdown, and a built `website.zip`.

Every successful run publishes a unique release. Reports include source status and
timestamps. Provider failures preserve diagnostics as artifacts, fail the run, and
do not publish a success-shaped release. A successful run commits only `docs/`,
`public/data/`, and `reports/` back to `main`, and explicitly requests a Pages build.
No credentials are uploaded. Report artifacts are retained
for 90 days; releases persist until deleted. Unzip the website and serve it over HTTP
(for example `python3 -m http.server 8080` from the extracted directory).

The website's snapshot belongs to that build. Successful weekly runs update the
checked-in data and the public Pages website together.

### GitHub Pages

The repository is public by the owner's explicit choice. Like
[kube-commander](https://github.com/asancheza/kube-commander), its static site lives
in **`main /docs`**.

```sh
npm run build:pages
```

Enable **Settings → Pages → Deploy from a branch → main → /docs**.
The build is configured for the `/sre-trends/` project path and also works under
an account-level custom domain. No project CNAME file is added.

The collector needs `contents: write` to persist snapshots and `pages: write` to
request a build. An explicit build request is necessary because commits made with
`GITHUB_TOKEN` do not automatically trigger a Pages build. The website and its
source-backed reports are public; only credentials remain in Secrets.

The bundled Inter font is redistributed under its SIL Open Font License, included
in `public/fonts/Inter-LICENSE.txt`. No external font CDN or analytics is used.

## MCP tool

The same collector is exposed as the stdio MCP server **sre-trends**, with tool
`discover_sre_content`. It does not write reports; it returns structured report JSON.

Example configuration for an MCP-capable client (replace the absolute path):

```json
{
  "mcpServers": {
    "sre-trends": {
      "command": "node",
      "args": ["/absolute/path/to/sre-trends/scripts/mcp.mjs"],
      "env": {
        "YOUTUBE_API_KEY": "<provide securely in your client>",
        "X_BEARER_TOKEN": "<provide securely in your client>"
      }
    }
  }
}
```

Example tool arguments:

```json
{
  "topics": ["site reliability", "kubernetes", "observability"],
  "days": 7,
  "limitPerSource": 20,
  "sources": ["youtube", "hackernews"]
}
```

No client configuration is automatically installed or modified.

## Ranking and limitations

- **YouTube:** total views, not private analytics or current traffic velocity.
- **X:** likes + replies + reposts + quotes, not conversion or revenue.
- **HN:** points, with comments displayed separately.
- Scores are sample percentiles calculated **within each source**, with ties sharing
  a percentile. The default feed interleaves source-local ranks. It does not compare
  a YouTube view with an HN point.
- Counts are observed once per run. Growth, acceleration, platform-wide virality,
  and creator-relative outperformance are **not** measured.
- Search terms can produce irrelevant matches. This version does not claim semantic
  AI filtering, automatic summaries, or trained trend prediction.
- No articles, transcripts, or complete videos are downloaded. Only limited metadata,
  short excerpts, source attribution and links are retained.
- Official ad libraries help research creative and positioning, but do not establish
  the best converting ads or their ROAS.

The content-brief button copies an original-work prompt template; it does not call
an AI provider. Reading-list items stay in this browser's local storage.

## Checks

```sh
npm run check
```

Tests cover source mapping, missing credentials, failures, time windows, safe links,
deduplication, source-local rankings, Markdown output, and MCP protocol discovery.
Provider tests use fixtures. A successful build or fixture test is not a claim that
credentialed YouTube/X access has been validated.
