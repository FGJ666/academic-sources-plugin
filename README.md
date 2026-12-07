# Academic Sources Plugin for LearnHarness

Search multiple academic sources for your next message and attach article text as lesson sources. Supports Wikipedia, arXiv, PubMed, DOAJ, and Semantic Scholar with per-source enable/disable controls.

## Features

- **Multi-source search**: Search across Wikipedia, arXiv, PubMed, DOAJ, and Semantic Scholar
- **Per-source controls**: Enable/disable each source individually in settings
- **Smart query planning**: Uses LearnHarness's cheap model to plan optimal search terms
- **Automatic attachment**: Fetches articles, splits into sections, attaches as markdown sources
- **On-device privacy**: Search queries go to public APIs; no private data leaves your machine

## Install

### From Releases (recommended, no build needed)
```bash
# Download latest release from GitHub Releases
unzip academic-sources-dist.zip -d "<plugins-dir>/academic-sources/dist"
```

### From Source (requires Node 20+, npm)
```bash
git clone https://github.com/FGJ666/academic-sources-plugin.git
cd academic-sources-plugin
npm install
npm run build
cp -r dist "<plugins-dir>/academic-sources/dist"
```

Or use the install script:
```bash
node academic-sources-plugin/scripts/install-plugin-local.mjs "<plugins-dir>"
```

Restart LearnHarness (Cmd+Q, then open). Go to Settings → Community plugins and enable **Academic Sources**.

## Usage

1. Enable the plugin in Settings
2. Open the attachment menu (paperclip icon) in any chat
3. Click **Academic Sources…** to configure:
   - **Enable Academic Sources**: Toggle on/off for the current chat
   - **Minimum/Maximum searches**: How many distinct search terms to try (1–10)
   - **Articles per search**: Results per search term (1–5)
   - **Deconstruct files**: Split articles into Introduction + sections
   - **Enabled Sources**: Check which sources to search (Wikipedia, arXiv, PubMed, DOAJ, Semantic Scholar)
4. Type your question and send — the plugin will search enabled sources and attach relevant articles

## Sources

| Source | Description | API | Rate Limits |
|--------|-------------|-----|-------------|
| **Wikipedia** | General knowledge, concepts, history | MediaWiki API | Generous, with backoff |
| **arXiv** | Physics, CS, Math, Biology preprints | arXiv API | 1 req/3s, polite use |
| **PubMed** | Biomedical literature | NCBI E-utilities | 3 req/s without key |
| **DOAJ** | Open access journals across disciplines | DOAJ API v2 | Reasonable limits |
| **Semantic Scholar** | AI/ML, CS, Biology papers with citations | Semantic Scholar API | 100 req/5min |

## Settings

| Setting | Range | Default | Description |
|---------|-------|---------|-------------|
| Enable Academic Sources | on/off | off | Toggle for current chat |
| Minimum searches | 1–10 | 1 | Fewest distinct search terms |
| Maximum searches | 1–10 | 3 | Most distinct search terms |
| Articles per search | 1–5 | 1 | Results per search term |
| Deconstruct files | on/off | on | Split into sections |
| Enabled Sources | checkboxes | Wikipedia | Which sources to search |

## Requirements

- LearnHarness 0.7.0+
- Configured "Cheap" model slot in LearnHarness settings (used for query planning)
- Internet access for source APIs

## License

MIT