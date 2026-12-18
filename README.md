# Academic Sources for LearnHarness

**English** · [Русский](README.ru.md) · [中文](README.zh.md) · [Español](README.es.md)

Attach real academic papers to your next chat message. Academic Sources plans a search with your cheap model, queries the sources you enable, deduplicates what comes back, and attaches the article text as lesson sources — so the agent answers from primary literature instead of guessing.

Supports **Wikipedia, arXiv, PubMed, DOAJ, Semantic Scholar, and OpenAlex**, each toggleable on its own.

![Academic Sources in action: configure sources, watch the progress bar above the composer, get papers attached to your message](assets/academic-sources-demo.gif)

## What it does

- **Plans the search** — uses the LearnHarness *Cheap* model slot to turn your request into 1–10 concrete search topics.
- **Searches only what you enabled** — every source has its own toggle; your selection is passed straight through to the backend.
- **Deduplicates across sources** — merges the same paper arriving from arXiv and Semantic Scholar by DOI, or by normalized title plus first author.
- **Attaches clean markdown** — writes one file per article, optionally split into Introduction and sections, and references the files in your message.
- **Shows progress while it works** — a compact bar above the composer steps through `Planning search…` → `Searching arXiv…` → `arXiv: 3 article(s)` → `Preparing 3 files…`.
- **Reports partial failures honestly** — if one source is down but another works, you still get the articles, plus a short warning such as `arXiv unavailable — searched Wikipedia` (hover for the underlying error).
- **Keeps your data local** — queries go to public APIs; nothing private leaves the machine and no account is required.

## Install

Requires **LearnHarness 0.9.1+** and a configured **Cheap** model slot (used only for query planning).

### From Releases (no build needed)

Download `academic-sources-0.2.1.zip` from the [latest release](https://github.com/FGJ666/academic-sources-plugin/releases/latest) and unzip it into your plugins directory:

```bash
unzip academic-sources-0.2.1.zip -d "<plugins-dir>/academic-sources/dist"
```

### From source

```bash
git clone https://github.com/FGJ666/academic-sources-plugin.git
cd academic-sources-plugin
npm ci
npm run build
node scripts/install-plugin-local.mjs "<plugins-dir>"
```

Restart LearnHarness (Cmd+Q, then open), then enable **Academic Sources** under **Settings → Community plugins**.

## Usage

1. Enable the plugin in **Settings → Community plugins**.
2. In a chat, open the attachment menu (paperclip) and click **Academic Sources…**.
3. Turn the feature on for this chat and pick your sources.
4. Send your question. The progress bar runs above the composer; when it finishes, the article files are attached and referenced in your message.

### Settings

| Setting | Range | Default | Meaning |
| --- | --- | --- | --- |
| Enable Academic Sources | on/off | off | Arms the plugin for the current chat |
| Minimum searches | 1–10 | 1 | Fewest search topics the planner may produce |
| Maximum searches | 1–10 | 3 | Most search topics the planner may produce |
| Articles per search | 1–5 | 1 | Results kept per search topic, per source |
| Deconstruct files | on/off | on | Split each article into Introduction and sections |
| Timeout | 30–600 s | 300 s | Overall budget for planning + all source requests |
| Enabled sources | per-source toggles | Wikipedia | Which APIs to query |
| Source mirrors | text | empty | Optional custom API base URL per source |

At least one source must stay enabled.

## Sources

| Source | Best for | API | Notes |
| --- | --- | --- | --- |
| **arXiv** | Physics, CS, math, biology preprints | `export.arxiv.org/api/query` (HTTPS) | Atom XML; query terms go to arXiv |
| **Wikipedia** | Background concepts and definitions | MediaWiki API | Plain-text extracts, disambiguation pages filtered out |
| **PubMed** | Biomedical literature | NCBI E-utilities | Two-step search + fetch; abstracts only |
| **DOAJ** | Open-access journals across fields | DOAJ API v2 | Bibliographic metadata and abstracts |
| **Semantic Scholar** | CS/AI papers with citation context | Graph API | May rate-limit; surfaced as a source warning, not a hard failure |
| **OpenAlex** | Multidisciplinary open-access works: economics, chemistry, preprints (SSRN, NBER, ChemRxiv, bioRxiv) | OpenAlex API | Free, no key required; keeps only works with an open-access full-text link |

Each source request has a 30-second timeout; the whole lookup is bounded by the **Timeout** setting.

## Troubleshooting

**"Could not prepare submission (Academic Sources): …"** — the message names the failing source and the reason, for example `arXiv returned HTTP 500`. Transient API errors usually clear on retry.

**"No readable articles matched from any enabled source (…)"** — every enabled source either failed or returned nothing for the planned topics. The parenthesised list shows each source's outcome. Try a more specific request, enable more sources, or retry later.

**"The query planner did not finish (stopReason: …)"** — the Cheap model slot failed or timed out. Reduce the maximum number of searches, or check model availability.

**Nothing appears while searching** — the progress bar is inserted above the composer. If it is missing, the plugin may not be active in this window; restart LearnHarness.

## Development

```bash
npm ci
npm run typecheck   # tsc --noEmit
npm test            # vitest, 161 tests
npm run build       # esbuild bundle into dist/
```

The installed layout is `<plugins-dir>/academic-sources/dist/` with `manifest.json`, `main.js`, `backend.cjs`, and `styles.css`. Runtime data (cached source files) lives in the sibling `data/` directory and is never part of the build.

## Privacy

- Search terms are sent to the public API of each enabled source.
- Article text is written to the plugin's local `data/sources/` directory and attached to your message.
- No account, API key, or telemetry is required.

## License

GNU Affero General Public License v3.0 or later — see [LICENSE](LICENSE).
