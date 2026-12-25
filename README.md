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
| Reddit | Top posts for r/sre, r/devops and r/kubernetes; titles from the Google News index when blocked (manual workflow) | No credential; no votes or comments from the index |
| Substack, Medium, TechCrunch | RSS titles and links from selected publications and topic tags (manual workflow) | No credential; no engagement metrics |
| GitHub | Trending repositories of the week (all, Go, HCL, Shell, Python, Rust, C++, Dockerfile) with new stars, filtered by infrastructure, cloud, SRE and LLM terms (manual workflow) | Public page, no credential |
| dev.to | Most-reacted articles of the window by tag, with reactions and comments (manual workflow) | Public API, no credential |
| X (no token) | Popular posts of selected accounts from the public profile widget, mostly not recent and rate limited (manual workflow, experimental). If CI is rate limited, the committed copy from `npm run snapshot:x` is used | No credential |
| TikTok | Public hashtag embeds with view counts (manual workflow, experimental) | No credential |
| Instagram, Threads | Public popular and search pages, ranked by likes (manual workflow, experimental) | No credential |
| LinkedIn, Instagram | Clearly labeled manual research links | Platform sign-in or separate API approval may be required |
| Ads | Meta and LinkedIn public ad library keyword samples with EU reach or impressions (manual workflow); Google and TikTok links | No credential; no clicks or conversions are published |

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

The weekly API collector does not scrape Reddit user content or metrics, archive
them in Git, or include them in releases. Its Reddit API connector is **not implemented**: the Data API
requires approved access and OAuth, and deleted content must be removed from any
stored copies. Immutable public weekly snapshots cannot meet that deletion
requirement without a different storage and retention design.
See the [Reddit Data API rules](https://support.reddithelp.com/hc/en-us/articles/16160319875092-Reddit-Data-API-Wiki).

The manual workflow below tries Reddit's public pages and, when they are blocked,
falls back to the Google News RSS index: title, date and a Google News link, with no
votes or comments. This is provisional; that feed's terms limit it to personal,
non-commercial use.

### Manual discovery without API keys

The **Manual browser discovery** Actions workflow downloads YouTube search HTML,
TikTok hashtag embeds, GitHub Trending pages and Substack/Medium/TechCrunch RSS, and uses ordinary headless Chromium
for Reddit. Run it manually with
up to twenty-four comma-separated topics, platforms, up to three Reddit communities
and a requested window. The default topics include cloud, AI engineering and LLM
engineering alongside SRE, Kubernetes, observability, platform engineering,
developer careers, Staff engineering, system design interviews, SRE tools,
DevOps tools, Kubernetes troubleshooting, Terraform tutorials and OpenTelemetry
tutorials, CNCF, KubeCon and DevSecOps. Tooling queries emphasize practical technical content; search matches
are not an independently verified relevance score.
Each topic samples up to 20 results (configurable to 25); matches are deduplicated
with their matching topics preserved and up to 200 items retained per platform.
YouTube and TikTok videos must have **more than 1,000 known views** (minimum 1,001).
Exactly 1,000 views, fewer views and unavailable counts are excluded. The minimum
can be raised through the workflow input; it does not apply to Reddit points.
YouTube falls back to Chromium when its HTML cannot be parsed. There is
no stealth mode, CAPTCHA solving, cookie import, proxy rotation or login bypass.
This is not a universal scraper, and it does not collect X or ad-library results.

Substack items come from the RSS feeds listed in `lib/feeds.mjs`, and Medium items
from topic-tag RSS (about ten latest per tag). Both are filtered to the requested
window and ordered by publish date; they carry no engagement metrics. TikTok uses
the public `tiktok.com/embed/tag/<tag>` pages. That data format is undocumented:
samples are not necessarily recent and may stop working. Their publish date is
derived from the video ID, an undocumented encoding.
The `#sre` tag is additionally filtered for technical terms. Platform terms may
restrict automated collection; review them before reusing this collector.
Instagram (`instagram.com/popular/<tag>`) and Threads search are read with headless
Chromium and no account, for the first five topic tags and up to ten posts per tag.
Instagram popular reels are not filtered by date; Threads is filtered to the window.
Meta's terms prohibit automated collection, so enable these sources at your own risk.
Opening a signal plays YouTube, TikTok and Instagram items in an embedded player.
X has no public-page collector: it needs the official API (`X_BEARER_TOKEN`).

After each manual run, **Deploy Pages** publishes the available results in
the normal platform tabs in **Discover** and source sections in **Weekly digest**.
API results are preferred per platform; public-page results fill platforms with
no eligible API results. Collection methods and failures are shown in details
and the **Collection status** panel in **Overview** (also available in Weekly),
not as a separate video feed. Discover starts at platform tabs, search and topic
filters, with compact refresh/export controls.
Topic filters only include topics present in the selected platform's actual
results (or the reading list), not empty configured searches. Switching platforms
clears a topic selection if it has no results on the new platform.
Overview contains collection
metrics, topic pulse, API connections, snapshot dates, workflow links and import
controls. Demo mode is available outside Discover's primary browsing flow.
The browser hides
published snapshots after 36 hours. The workflow runs daily (10:23 UTC, with the
default settings and a 30-day window); run it manually to refresh sooner.

Alternatively, download and unzip the workflow artifact, then import `latest.json`
in either view. Both views share the imported results while the app remains open.
Reload or **Clear import** removes imported data. Importing does not upload data
or write to browser storage; explicitly bookmarked items are saved in the existing
browser-local reading list.

### Creators and related videos

The **Creators** view discovers YouTube channels from the collected videos'
public channel IDs. The workflow checks up to 100 candidate channel pages
(configured seed URLs first, then the most-viewed channel of each topic in turn),
and opens their ordinary public **Popular** tab. It retains up to five qualifying videos per eligible creator across the
channel's full history, independently of the discovery search's date window.
The default seed includes `https://www.youtube.com/@st.moreau/videos`.
The signal detail panel links to other videos from the same verified channel's
collected top five; the current video is excluded from that related list.

Channels must establish **more than 1,000 subscribers** and their videos **more
than 1,000 views**. Public display counts can be rounded: the collector preserves
those labels and uses conservative lower bounds to qualify them, never pretending
they are exact counts. Hidden or ambiguous counts are excluded. Popular ordering
comes from the public tab, not a claim of platform-wide virality or recent growth.
These are bounded page samples, not exhaustive channel archives.

Use `--creator-limit 0` to disable this step, or `--creator-limit 1` for a smaller
run; the maximum is 100. `--creator-seeds` accepts up to three comma-separated
public YouTube channel URLs. Excluded channels and extraction failures are
visible in Overview. Creator metadata shares the manual snapshot's 36-hour
display lifetime and is not committed to Git. UI JSON exports retain the original
API report fields and include a separate `browserCollection` for browser results
and creators; demo exports never include the real browser collection.

Saved, fully rendered Reddit `.html` pages can also be imported; scripts and
page markup are never attached to the live document.

Results contain titles, authors, canonical links and public counts when available,
not full post bodies or videos. Relative publication labels stay relative and
missing counts remain null. YouTube search requests an `after:` date, but relative
or unavailable dates are not treated as verified timestamps. Reddit uses week or
month community top posts rather than keyword matching; TikTok has no date filter.
Ordering is by available views or Reddit points (publish date for Substack and Medium) within a bounded source sample,
not global traffic, growth, ad conversions or ROAS.

Sources & setup separates platforms from providers: official APIs, public HTML /
Chromium, RSS, hashtag embeds, and unconfigured future providers. Apify actors are **not integrated** or
run; they require a verified actor mapping, token and approved spending limit.
Ad libraries are limited to the keyword samples above; competitors' clicks and conversions are not
assumed public, and reach or impressions must not be relabeled as clicks.

Ad libraries: `--ad-queries` (workflow input `ad_queries`, default
`observability,kubernetes,devops,platform engineering`, up to six, empty disables) samples
up to eight ads per keyword from the public Meta (active, searched in Germany) and LinkedIn
(DE, FR, ES, NL, IE) libraries, so the sample only covers ads shown in the EU.
It opens up to sixteen candidates per keyword and keeps the eight with the widest delivery:
Meta's estimated EU reach (people) or LinkedIn's total impression range. The two metrics are not comparable.
Kept per ad: advertiser, up to 2,000 characters of copy, start date, thumbnail, that figure, the
destination link with its headline and button, and a link to the library record. Meta also yields
targeted age, gender and countries with the EU reach split; LinkedIn yields format, payer and
targeted languages and locations.
Meta may answer HTTP 403 and still render results; nothing solves or bypasses captchas.
Both platforms' terms restrict automated collection, so review them before relying on it.
TikTok's library shows a captcha and Google's was not verified, so both stay links.

### Signals

- **Relevance**: TikTok, Instagram and Threads posts need a technical term besides
  ambiguous ones such as #terraform or #cncf; known off-topic clips (games, trains) are
  dropped. Hashtags are removed from titles. Rule-based, so some noise can remain.
- **Outlier**: a video's views divided by the median of that channel's recent uploads
  (channels in Creators only). `2×` or more is a breakout; a breakout from a channel
  under 100K subscribers is a hidden gem. Very high ratios often reflect paid promotion.
- **Views per day**: views over the approximate age. Not a measured growth rate.
- **What's working**: each post against the median of its own platform (views, points,
  or likes plus comments), grouped by topic, title hook and structure (at least three
  posts) for the last 7 days, 30 days or all time. The headline is the best hook and
  topic pair with at least five posts. Posts without metrics (Substack, Medium,
  TechCrunch, Reddit index results) are left out. Correlation only.
- **Viral first** (default feed order): each post against its platform median. Sources
  without metrics, including Medium (its popularity pages block automated access),
  sort last.
- **Viral now / All-time**: `2×` that platform median, published in the last 14 days or
  over six months ago. Items without a date match neither.
- **Creator size**: under 10K, 10K–100K or 100K+ subscribers; only known YouTube creators.
- **Weekly strategist**: copies a prompt with those patterns and linked proof posts for
  a 5-day plan in your own AI tool.
- **Analyze idea / Copy AI prompt**: rule-based title pattern and a prompt for your own
  AI tool.
- **Rising this week**: average daily increase of views, points or likes against the
  oldest collection of the past seven days, at least 12 hours older. The history lives
  in the `signal-history` Actions artifact. New items and GitHub repositories have none.
- **Full transcript of one video**: `npm run transcript -- "<YouTube URL>"` prints it in
  your terminal for personal research. It is not stored or published. On the site,
  **View transcript** does the same without a local setup: it runs a workflow in the private
  `sre-trends-transcripts` repository and reads the result with your fine-grained GitHub
  token (that repository only; Actions: read and write, Contents: read), kept in
  `sessionStorage`. Videos in the player also start with captions when available.
- **Spoken openings**: the first 30 seconds (up to 280 characters) of the public
  transcript of the 25 most viewed YouTube videos (`--hook-limit`, 0 disables). Full
  transcripts are not stored. Videos without a transcript, or a blocked page, have none.
- **Write a script with AI**: optional, with your own Anthropic or OpenAI API key. The
  key stays in the tab's `sessionStorage` and requests go from your browser to the
  provider, at your cost. Nothing else in the app calls a model.
- **Weekly digest**: the **Weekly digest** workflow opens a GitHub issue every Monday
  with the fastest growing signals, or the most viewed ones until there is history.
  Add a `SLACK_WEBHOOK_URL` repository secret to also post it to Slack.

The MCP server (`npm run mcp` or `node scripts/mcp.mjs`) also exposes `find_outliers`,
and `weekly_strategy`,
which read the published snapshot. Thumbnails load directly from platform CDNs
(allowlisted hosts); signed Meta, LinkedIn and TikTok image URLs can expire.

A failed platform is reported in the UI and as a workflow warning; the run fails only
when no items are collected.

The JSON is gitignored under `reports/manual/`, `public/data/manual-latest.json`
and `docs/data/manual-latest.json`: it is not committed to Git or added to releases.
The scraper has read-only repository permissions and retains its downloadable
artifact for one day. A separate Pages workflow validates and deploys a fresh
snapshot, selecting the newest unexpired main-branch artifact by creation time
rather than API response order; its deployment artifact also has one-day retention. Published metadata
is public. UI expiry does not guarantee deletion from CDN caches or previous
deployment storage; this is not a deletion-synchronized Reddit API integration.
User-downloaded copies remain under the user's control. Partial results are preserved even when
another platform fails.

Local equivalent:

```sh
npx playwright install chromium
npm run discover:browser -- --query "cloud engineering,ai engineering,kubernetes" --sources youtube,reddit,tiktok,substack,medium --communities sre --days 30 --per-topic 20 --limit 200 --min-views 1001
```

The original weekly API collection remains separate. GitHub Pages displays
workflow-generated snapshots; it cannot run Chromium or credentialed requests
inside a static browser tab.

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
`public/data/`, and `reports/` back to `main`. Completion triggers **Deploy Pages**,
including for GitHub-token commits that do not trigger ordinary push workflows.
No credentials are uploaded. Report artifacts are retained
for 90 days; releases persist until deleted. Unzip the website and serve it over HTTP
(for example `python3 -m http.server 8080` from the extracted directory).

The website's snapshot belongs to that build. Successful weekly runs update the
checked-in data and the public Pages website together.

### GitHub Pages

The repository is public by the owner's explicit choice. The site still builds
into `docs/`, but Pages uses **GitHub Actions deployment** so browser-discovery
metadata can be published without committing it to Git.

```sh
npm run build:pages
```

Select **Settings → Pages → Source → GitHub Actions**.
The build is configured for the `/sre-trends/` project path and also works under
an account-level custom domain. No project CNAME file is added.

The weekly collector needs `contents: write` to persist API snapshots. The separate
Pages workflow has `actions: read` to read the latest manual artifact, plus
`pages: write` and `id-token: write` to deploy. It runs on pushes, manual dispatch,
and completion of either collection workflow. It always checks out `main`, never
executes artifact content, and publishes only schema-validated manual metadata.
The website and its source-backed reports are public; credentials remain in Secrets.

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
