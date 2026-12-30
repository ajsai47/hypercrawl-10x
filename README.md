<img src="docs/img/hypercrawl.png" width="96" height="96" alt="">

# HyperCrawl

**Give your AI agent the web: read any page, pull the data, take actions. Self-hosted, with honest answers.**

HyperCrawl is an open-source web tool for AI agents. Point it at a URL and it returns clean text or structured data, using a real browser when a page needs one. When it can't get the page, it says so instead of making something up. It runs on your own machine as an MCP server or a REST API, and it can use your own logged-in Chrome sessions for pages behind a login.

## Benchmarks

Automated checks gate every change: typecheck, the offline benchmark gate, and the test suite.

### Head-to-head: the original release vs today, on pages neither has seen

We ran both versions side by side, at the same time, on **299 real-world pages from 198 sites**. The pages were sampled at random from the web, labelled, sealed before the code under test was final, and scored exactly once. Neither version was tuned on them. Readability is included as a reference.

![Original release vs today on unseen pages: tasks 65.1% to 93.1%, data 44.2% to 90.5%, pages fully right 35.8% to 70.3%, reads 86.9% to 95.8%](docs/img/before-after.png)

| | Original release | **HyperCrawl today** | Change |
| --- | --- | --- | --- |
| **Tasks done correctly** | 65.1% | **93.1%** | **+27.9 points** (95% CI +22.1 to +33.8) |
| **Data extraction correct** | 44.2% | **90.5%** | **2× as often** (+46.2 points) |
| **Page reads correct** | 86.9% | **95.8%** | +8.9 points (95% CI +3.6 to +15.1) |
| **Pages where every task was right** | 35.8% | **70.3%** | **2×** |
| **Confidently wrong answers** | 4.4% | **2.3%** | about half (−2.1 points) |
| **Median time per page** | 5.0 s | **1.6 s** | **3× faster** |
| **Slowest 5% of pages (p95)** | 66.0 s | **10.1 s** | **6.5× faster** |
| **Browser time, all pages** | 4,901 s | **563 s** | **8.7× less** |

The original release scored 9.2 points *below* Readability. Today's version scores **18.7 points above it** (95% CI +13.1 to +24.5), with about a fifth of its confidently wrong answers (2.3% vs 12.6%).

![Accuracy vs speed on unseen pages: today 93.1% at 1.6 s per page; original 65.1% at 5.0 s; Readability 74.4% at 0.28 s](docs/img/pareto.png)

![Tasks done correctly by page type, original release to today, on unseen pages](docs/img/by-page-type.png)

The weakest spots are JavaScript-heavy apps and bot-challenge sites. There are only 12 tasks of each in this sample, so treat those two rows as rough.

**The same story on our tuning pages.** On the 272 development pages, the gap was +17.0 points (95% CI +13.5 to +20.4), with a median of 22.0 s vs 2.2 s per page. That run also scores the blocked-page check. [Details](docs/results/README.md#original-release-vs-today-dev-set).

### Today vs Readability, on unseen pages

![Unseen pages: HyperCrawl vs Readability](docs/img/unseen-vs-readability.png)

| | HyperCrawl today | Readability (standard extractor) |
| --- | --- | --- |
| **Tasks done correctly** | **93.1%** | 74.4% |
| **Page reads correct** | **95.8%** | 69.1% |
| **Data extraction correct** | **90.5%** | 79.4% |
| **Confidently wrong answers** | **2.3%** | 12.6% |

**What we didn't hit.** The latest round of work (Phase 9) aimed for +1.5 points over the previous version on these pages and got +0.5 (95% CI −0.5 to +1.6): no worse, but not the gain it targeted. Reads (95.8%) and data (90.5%) are now near the ceiling of this benchmark, so the next gains have to come from specific weak spots and real agent workloads. [Full results](docs/results/README.md#phase-9-on-unseen-pages-holdout3).

### Original release vs today, on our automated test suite

The test suite has grown since the original release, so each row gives the number of cases at both points.

| | Original release | Today |
| --- | --- | --- |
| Tools an agent has to load | 66 tools, 46 KB | **9 tools, 11 KB** (−76%) |
| "Success" reported with irrelevant data | 7 cases | **0** (of 46 cases) |
| Wrong values after a site redesign | 9 of 26 fields | **0 of 38** (it abstains instead of guessing) |
| Broken auto-generated selectors shipped | 14 of 34 | **0 of 20** |
| Requests to internal network addresses through the crawler | accepted | **blocked on every fetch path** (test-enforced) |
| Repeat visits to a known page pattern | full browser render each time | **one plain fetch, median 0.34 s**, on 70% of sites |

### What's new

- **Honest answers.** A blocked page, a sign-in wall or an empty app comes back as a clear error code, not junk text passed off as content.
- **Learns as it goes.** After one successful data pull from a page pattern, later pages of that pattern are answered from a fast plain fetch, with no browser. ([How it works](docs/ARCHITECTURE.md#4-getting-data-the-acquisition-ladder-hypercrawl_data-actionacquire))
- **Safe actions.** Posting, form-filling and other irreversible steps are previews until you confirm them, and each one runs only once per idempotency key.
- **A small, clear tool surface.** Nine verbs (read, find, data, act, session, watch, status, runs, plus LinkedIn) replace 66 separate tools.
- **Locked down by default.** A single egress policy covers every fetch path, the legacy endpoints require authentication, and the cookie bridge checks its caller.

### How we measure

- Every phase has a written plan with targets set before the work started.
- The final test runs on fresh pages sampled at random, which the team never sees until a one-time look at the end.
- Results are reported with sample sizes and confidence intervals, including targets we missed.

**Check the numbers yourself:** [docs/results](docs/results/README.md) has, for each run:
- the versions compared and evaluation setup;
- the SHA-256 of each sealed page set's labels;
- the full analysis output;
- the commands to re-run it.

The benchmark harness is in `bench/exp/`.

## How it works

One server, three ways in, and one safety check on every request that leaves it.

![HyperCrawl system overview](docs/img/diagrams/system-overview.png)

**Reading a page.** HyperCrawl tries one plain fetch first and only opens a real browser when the page needs it. A page that isn't real content comes back as a clear error code, not junk text.

![Reading a page](docs/img/diagrams/read-path.png)

**Getting data.** HyperCrawl tries the cheapest method first, counts a result only if the requested value is actually in it, and learns from each success so later pages of the same pattern are faster.

![The acquisition ladder](docs/img/diagrams/data-ladder.png)

More diagrams (how requests get in, safe actions, security, the package map) are in **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.

## Features in detail

- **Crawl and extract.** Render a page (Playwright or Puppeteer, with stealth) and get
  markdown, HTML or structured fields back.
- **Read scripts.** After a first hydration win on a host and page pattern whose data is in
  the plain HTML, later pages of that pattern are answered from one plain fetch, without a
  browser (`HYPERCRAWL_READ_SCRIPTS`, on by default). On the repeat-visit dev benchmark
  (25 sites, 89 pages) visits 2..n reused a script on 21 sites (70%), at a median 0.34 s.
- **Acquisition ladder.** `hypercrawl_data action=acquire` tries the cheapest path first
  (API replay and hydration data, then a learned tool) under a cost and time budget. The
  model-backed rungs (a DOM agent, set-of-marks, a vision agent) and tool generation are
  opt-in with `HYPERCRAWL_LLM=1`; the default build calls no model.
- **Whole-site work.** `hypercrawl_find action=map` discovers same-origin URLs (sitemap plus
  link following); `hypercrawl_read mode=site` crawls them, with change tracking between runs.
- **Search.** `hypercrawl_find` across DuckDuckGo, Bing, Brave or your own SearXNG,
  with block-aware escalation and optional result scraping.
- **Action scripts.** Deterministic, verified scripts for posting on X and Reddit, filling
  a contact form and checking a login: dry-run by default, with idempotency keys, receipts
  and daily caps. See [docs/actions.md](docs/actions.md).
- **Request log and router.** Every `hypercrawl_read` / `hypercrawl_data` call is logged
  (features, route, outcome, latency, $). Route choosers and a planner exist as a library and
  are evaluated in simulation only; see [packages/router](packages/router/README.md).
- **Identity and pacing.** One stable device, locale and timezone per account, and human
  pacing on browser actions (on by default). See
  [docs/identity-and-pacing.md](docs/identity-and-pacing.md).
- **Signed-in pages.** The Collector Chrome extension sends cookies from your own
  browser on demand. Sessions are encrypted at rest.
- **Platforms.** Native providers for TikTok, Instagram, X, Facebook, LinkedIn, Reddit,
  beehiiv and Luma return structured records instead of prose.
- **Honest outcomes.** A page that can't be read fails with a typed code instead of junk text:
  - `BLOCKED_403` / `BLOCKED_429` for bot blocks;
  - `AUTH_WALL` for sign-in walls;
  - `APP_SHELL` for apps that never rendered content;
  - `EMPTY` for pages with no usable content.

  See [docs/error-codes.md](docs/error-codes.md).
- **Safe commits.** `apply` and `script` actions are dry-run previews unless they get
  `confirm:true` with an `idempotencyKey`. A repeated key returns the first result instead of
  acting twice. In snapshot step mode, irreversible steps (send, submit, pay, delete) also
  need `confirm:true`.
- **Snapshot reads (experimental).** `HYPERCRAWL_SNAPSHOT=1` adds a compact accessibility-tree
  read (`format: "snapshot"`) and one-step-at-a-time browser actions by stable `@ref`. See
  [Snapshot reads](docs/USAGE.md#snapshot-reads-and-ref-steps-experimental-opt-in).
- **Escalation for blocked pages.** Direct fetch, then an optional residential proxy,
  CAPTCHA solver and managed unblocker, all opt-in by configuration.

## Where a read runs

For a single page, `hypercrawl_read` reports the HTTP status of the final document in
`structuredContent.httpStatus` and a separate text block such as `HTTP status: 200`.
The page or error stays in the first block. The MCP `isError` flag also appears
in `structuredContent.isError` and a separate text block such as `MCP isError: true`.
Check it even for HTTP 200, which can accompany an unusable challenge page.
When the server has no HTTP code, it omits these extra fields and text blocks.

For the default MCP tool `hypercrawl_read`, choose the route before sending a request.

| Task | Where it runs |
| --- | --- |
| Approved LinkedIn page in the current Chrome profile | The local Collector reads it on the device. Chrome uses its existing network. |
| One ordinary public page, such as documentation or news | The MCP engine runs it on the VM when hosted. Use `public: true` for an anonymous GET. |
| Whole site, supported social host, job board or directory | The engine requires a metered proxy before the first request, including robots.txt. |
| Other repeated reads, previously limited sites or explicit IP protection | Set `protectIp: true` on each read before starting. |

A local stdio launcher can forward work to a VM. A standalone server runs on its own host.
For an existing tab, native app, device-bound sign-in or MFA, keep the interaction on the
device with an authorized local tool or the user. Collector page reads support LinkedIn only.

**IPRoyal setup.** On the engine, supply the HTTP(S) proxy URL through the secret
`HYPERCRAWL_PROTECTED_PROXY`. Put its exact host or IP in `HYPERCRAWL_METERED_PROXY_HOSTS`.
Use a sticky exit if a job needs a stable IP. Keep the dedicated exit separate from the
ordinary proxy pool and optional escalation settings to avoid paying for routine reads.
The SSH launcher still requires its existing default egress configuration.
Refresh the [Collector catalog and broker](docs/linkedin-current-profile.md#connect) after upgrading both ends.

Protected reads use bounded anonymous GETs. With missing or paused protection they stop.
Site mode now requires that configuration and follows same-origin links for up to 50 pages.
See [routing details and limits](docs/crawler-policy.md#protected-mcp-reads).
Verify the exit with an authorized IP echo endpoint before relying on a particular provider.
A proxy changes the address seen by the site. It does not hide an account or grant access.

## Quick start

Requires Node 22+.

```sh
git clone https://github.com/ajsai47/hypercrawl-10x.git
cd hypercrawl-10x
npm install
npx playwright install chromium

npx tsx packages/cli/src/index.ts doctor
npx tsx packages/cli/src/index.ts crawl https://www.iana.org/help/example-domains
```

**Optional IP protection during onboarding.** Each user can skip IPRoyal. Skipping
keeps ordinary public reads available and leaves any existing settings alone.
Requests requiring protection stop if no suitable proxy is configured.
On your own engine host, run `npm run setup:iproyal` in a private terminal.
The prompt defaults to No. If enabled, enter the HTTP(S) proxy URL with
percent-encoded credentials at the hidden prompt. No traffic is sent during setup.

The user service reads `~/.config/hypercrawl/iproyal.env` on restart. For standalone
stdio, launch with `node --env-file="$HOME/.config/hypercrawl/iproyal.env" --import tsx packages/cli/src/index.ts serve`.
To opt out, remove this optional file and restart the engine without proxy variables.
On shared infrastructure, isolate each user's engine and secrets. Never point a
shared process at a personal file or send a proxy URL to a chat or MCP tool.
[Check the exit before relying on it](#where-a-read-runs).

Tool generation and the agent tiers call a model, so they are
off until you set `HYPERCRAWL_LLM=1` and a model credential such as `ANTHROPIC_API_KEY`
(see [Model-backed paths](docs/USAGE.md#model-backed-paths-opt-in)). Every other setting is
optional; see [docs/CONFIG.md](docs/CONFIG.md).

### Use it from an MCP client (stdio)

```json
{
  "mcpServers": {
    "hypercrawl": {
      "command": "npx",
      "args": ["tsx", "/path/to/hypercrawl/packages/cli/src/index.ts", "serve"]
    }
  }
}
```

There is also a standalone stdio package in [`packages/hypercrawl-mcp`](packages/hypercrawl-mcp).

### MCP tools

By default the server lists 8 verbs plus `hypercrawl_linkedin_read`:

| Tool | What it does |
| --- | --- |
| `hypercrawl_read` | Page or site as markdown (`mode=page\|site`; `public=true` for an anonymous GET) |
| `hypercrawl_data` | Structured data (`action=get\|acquire\|extract\|generate\|inspect\|quality\|platform\|site`) |
| `hypercrawl_act` | Browser steps on an open session, `agent`, and `apply` (dry-run unless `confirm:true` + `idempotencyKey`) |
| `hypercrawl_find` | Web search, a site's URL map, platform search |
| `hypercrawl_session` | Saved logins, the account pool, opening and closing browsers |
| `hypercrawl_watch` | Schedules, webhooks and change-tracking streams |
| `hypercrawl_runs` | Async runs and their datasets |
| `hypercrawl_status` | Version, setup, telemetry and learned tools (state reads only: no page fetch) |
| `hypercrawl_linkedin_read` | A LinkedIn page; kept by name so the Collector gateway reads it through your Chrome |

Each verb takes an `action` (or `mode`) and routes to the same handler as the matching
single-purpose tool, with the same argument validation and API-key scope.

> **Breaking change.** The old single-purpose names (`hypercrawl_crawl`, `hypercrawl_acquire`,
> `hypercrawl_search`, `hypercrawl_browser_*`, ...) and the previous 11-tool `core` default are
> no longer listed by default. A client that calls them gets "tool not found" until the server
> sets `HYPERCRAWL_TOOLSETS=legacy` (or `core`). See
> [Upgrading](docs/USAGE.md#upgrading-legacy-tool-names-breaking-change) for the mapping to verbs.

`HYPERCRAWL_TOOLSETS` selects other toolsets (`core` for the previous 11-tool default,
`legacy` for every single-purpose tool from earlier releases, kept for one release, or
`browser`, `auth`, `ops`, ...) or single tools by name; `HYPERCRAWL_TOOLSETS=all` lists
everything. See [docs/USAGE.md](docs/USAGE.md#mcp-tools-and-toolsets).

### Run the HTTP server

```sh
npx tsx packages/cli/src/index.ts serve --transport http   # http://127.0.0.1:9967/mcp
```

The HTTP transport serves MCP at `/mcp` and a REST API at `/v1/*`. Remote callers
authenticate with one of:

- a per-user API key (`hc_…`), created with `hypercrawl apikey create` (needs `DATABASE_URL`)
- MCP OAuth for clients such as claude.ai connectors (`HYPERCRAWL_OAUTH_ENABLED=1`)
- a shared service token (`HYPERCRAWL_MCP_TOKEN`)

`HYPERCRAWL_AUTH_DISABLED=1` turns auth off for loopback callers only; remote peers are
still refused.

The server only answers requests whose `Host` is a loopback name, the host of
`HYPERCRAWL_PUBLIC_URL`, or one listed in `HYPERCRAWL_ALLOWED_HOSTS` (comma-separated;
`*` turns the check off), refuses browser `Origin`s outside that list, and requires
`Content-Type: application/json` on JSON POSTs. Crawls and browser navigations refuse
loopback, private, link-local (cloud metadata) and other non-public destinations;
set `HYPERCRAWL_ALLOW_PRIVATE_NETWORK=1` only for local development against local pages.

## Documentation

- [Usage and tools](docs/USAGE.md): CLI commands, the MCP verbs, upgrading from legacy names
- [Configuration reference](docs/CONFIG.md): every setting and its default (generated)
- [Action scripts](docs/actions.md): posting, replying, forms and login checks
- [Identity, stealth and pacing](docs/identity-and-pacing.md)
- [Router and planner](packages/router/README.md): request log, route choosers, simulation
- [Self-hosting](deploy/README.md): systemd unit, Docker image and database setup
- [Error codes](docs/error-codes.md)
- [Benchmark results](docs/results/README.md)
- [Crawler policy](docs/crawler-policy.md)
- [LinkedIn through your own browser](docs/linkedin-current-profile.md)
- [Collector extension](packages/extension/README.md)

## Configuration highlights

| Variable | Purpose |
| --- | --- |
| `HYPERCRAWL_LLM` | `1` turns on the model-backed paths (off by default) |
| `ANTHROPIC_API_KEY` | Model credential for those paths, with `HYPERCRAWL_LLM=1` |
| `DATABASE_URL`, `APP_DATABASE_URL` | Postgres for API keys, sessions, account pool, runs and tracking |
| `SESSION_ENC_KEY` | Encrypts stored sessions and account state |
| `HYPERCRAWL_PROXY`, `HYPERCRAWL_PROXIES` | Default egress proxy or pool |
| `HYPERCRAWL_RESIDENTIAL_PROXY` | Escalation exit for soft-blocked pages |
| `HYPERCRAWL_NATIVE_PROXY` | Sticky exit for native platform capture |
| `HYPERCRAWL_METERED_PROXY_HOSTS` | Hosts of a pay-per-GB proxy, for byte metering and pausing |
| `HYPERCRAWL_CAPTCHA_API_KEY` | CAPTCHA escalation rung |
| `HYPERCRAWL_SEARXNG_URL` | Your own SearXNG instance for search |
| `HYPERCRAWL_TOOLSETS` | MCP tools to list (default `verbs`; `legacy` or `all` for every tool) |
| `HYPERCRAWL_HUMANIZE` | Human pacing on browser actions: `auto` (default: fast unless risk or friction calls for careful or safe), `off`/`fast`, `light`/`careful` or `full`/`safe` |
| `HYPERCRAWL_SNAPSHOT` | `1` turns on snapshot reads and ref-based steps (experimental, off by default) |
| `HYPERCRAWL_HEADLESS_MODE` | Chromium build: `new` (default), `auto` or `shell` |

The full list, with defaults, is in [docs/CONFIG.md](docs/CONFIG.md) and [`.env.example`](.env.example).

## Repository layout

For how a request flows through these packages, with diagrams of the read, data and action paths, see **[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**.


| Package | What it holds |
| --- | --- |
| `packages/core` | Fetching, browsers, proxies, escalation, search |
| `packages/agent` | DOM, set-of-marks and vision agents (loaded only with `HYPERCRAWL_LLM=1`) |
| `packages/browser` | Page drivers, form filling and human pacing |
| `packages/scripts` | Action scripts, their runtime and receipts |
| `packages/router` | Request log, route choosers and the planner |
| `packages/toolgen` | Tool generation and replay |
| `packages/platforms` | Native platform providers |
| `packages/mcp-server` | MCP tools and the REST facade |
| `packages/cli` | The `hypercrawl` CLI and HTTP server |
| `packages/registry`, `packages/db` | Persistence (Postgres, Drizzle) |
| `packages/bridge`, `packages/extension` | Collector bridge and Chrome extension |
| `packages/hypercrawl-mcp` | Standalone stdio MCP package |

## Development

```sh
npm run typecheck
npm test
```

Some suites start Postgres with testcontainers (needs Docker) or launch a real browser;
they skip or fail without those.

## Responsible use

Respect each site's terms and robots rules. HyperCrawl applies per-host pacing by default
(`HYPERCRAWL_CRAWL_DELAY_MS`) and can honour robots.txt. Only automate accounts you own or
are authorized to use.

## License

[MIT](LICENSE)
