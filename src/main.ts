// LearnHarness 0.7.0 compatibility adapter
const ANCHOR = 'button[data-testid="attach-files"]';
const MENU = '[data-testid="attachment-popup"][role="menu"]';
const COMPOSER = '[data-attachment-composer]';
const ARMED = 'data-academic-sources-armed';
const OPENING_DRAFT = (path: string) => path === '/' || path === '/chat/new';
const CHAT_ROUTE = /^\/chat\/([^/]+)$/;
const SETTINGS_KEY = 'academic-sources.preferences';
const COUNTS = Array.from({ length: 10 }, (_, index) => index + 1);
const ARTICLE_COUNTS = COUNTS.slice(0, 5);

// Inject styles for menu indicator
if (typeof CSSStyleSheet !== 'undefined' && typeof document.adoptedStyleSheets !== 'undefined') {
  const styleSheet = new CSSStyleSheet();
  styleSheet.replaceSync(`
    .lh-academic-sources-menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-left: 8px;
    }
    .lh-academic-sources-indicator {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: transparent;
      border: 1.5px solid var(--border, var(--muted-foreground, #888));
      transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
      flex-shrink: 0;
    }
    .lh-academic-sources-menu-item[data-armed="true"] .lh-academic-sources-indicator {
      /* Use contrasting orange that works on both dark and light themes */
      background: #fe8019;
      border-color: #fe8019;
      box-shadow: 0 0 0 2px color-mix(in srgb, #fe8019 25%, transparent);
    }
    .lh-academic-sources-menu-item[data-armed="true"] {
      font-weight: 500;
      color: var(--foreground, inherit);
    }
    /* Hide any native checkbox appearance from LearnHarness menu */
    .lh-academic-sources-menu-item::before,
    .lh-academic-sources-menu-item::after {
      display: none !important;
      content: none !important;
    }
    .lh-academic-sources-menu-item input[type="checkbox"] {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
      opacity: 0 !important;
      pointer-events: none !important;
      position: absolute !important;
      left: -9999px !important;
    }
    /* The host renders dropdown triggers (data-thin-select) as shrinkable flex
       items with min-w-0, so long row descriptions squeeze the trigger down to
       just the chevron and the selected number becomes unreadable. Keep the
       trigger content-sized inside the plugin dialog. */
    [data-academic-sources-dialog] [data-thin-select] {
      flex-shrink: 0;
      min-width: 3.5rem;
      justify-content: space-between;
    }
  `);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, styleSheet];
} else {
  // Fallback for environments without constructible stylesheets (e.g., JSDOM)
  const style = document.createElement('style');
  style.textContent = `
    .lh-academic-sources-menu-item {
      display: flex;
      align-items: center;
      gap: 8px;
      padding-left: 8px;
    }
    .lh-academic-sources-indicator {
      width: 8px;
      height: 8px;
      border-radius: 50%;
      background: transparent;
      border: 1.5px solid #888;
      transition: background 150ms ease, border-color 150ms ease, box-shadow 150ms ease;
      flex-shrink: 0;
    }
    .lh-academic-sources-menu-item[data-armed="true"] .lh-academic-sources-indicator {
      /* Contrasting orange (Gruvbox orange) */
      background: #fe8019;
      border-color: #fe8019;
      box-shadow: 0 0 0 2px rgba(254, 128, 25, 0.25);
    }
    .lh-academic-sources-menu-item[data-armed="true"] {
      font-weight: 500;
    }
    /* Hide any native checkbox appearance from LearnHarness menu */
    .lh-academic-sources-menu-item::before,
    .lh-academic-sources-menu-item::after {
      display: none !important;
      content: none !important;
    }
    .lh-academic-sources-menu-item input[type="checkbox"] {
      display: none !important;
      width: 0 !important;
      height: 0 !important;
      opacity: 0 !important;
      pointer-events: none !important;
      position: absolute !important;
      left: -9999px !important;
    }
    [data-academic-sources-dialog] [data-thin-select] {
      flex-shrink: 0;
      min-width: 3.5rem;
      justify-content: space-between;
    }
  `;
  document.head.appendChild(style);
}

interface Preferences {
  min: number;
  max: number;
  perSearch: number;
  split: boolean;
  enabledSources: string[];
  mirrors: Record<string, string>;
  timeout: number;
}

function readPreferences(): Preferences {
  try {
    const value = JSON.parse(window.localStorage.getItem(SETTINGS_KEY) || '{}');
    if (COUNTS.includes(value?.min) && COUNTS.includes(value?.max) && value.min <= value.max && 
        typeof value.split === 'boolean' && Array.isArray(value.enabledSources)) {
      return { 
        min: value.min, 
        max: value.max, 
        split: value.split, 
        perSearch: ARTICLE_COUNTS.includes(value.perSearch) ? value.perSearch : 1,
        enabledSources: value.enabledSources.length ? value.enabledSources : ['wikipedia'],
        mirrors: value.mirrors && typeof value.mirrors === 'object' ? value.mirrors : {},
        timeout: typeof value.timeout === 'number' && value.timeout >= 30 && value.timeout <= 600 ? value.timeout : 300,
      };
    }
  } catch { /* storage is optional */ }
  return { min: 1, max: 3, perSearch: 1, split: true, enabledSources: ['wikipedia'], mirrors: {}, timeout: 300 };
}

function hasNativeOpening(route: string): boolean {
  const id = CHAT_ROUTE.exec(route)?.[1];
  if (!id) return false;
  try {
    const entry = JSON.parse(window.sessionStorage.getItem(`lh.openingPrompt.${id}`) || '{}');
    return typeof entry?.text === 'string' && Boolean(entry.text.trim()) && typeof entry.attempted === 'boolean';
  } catch {
    return false;
  }
}

function quotePath(path: string): string {
  if (typeof path !== 'string' || !(/^(?:\/|~\/|[a-z]:[\\/]|\\\\\\\\)/i.test(path)) || /[\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(path)) {
    throw new Error('Academic Sources did not return a valid attachment path.');
  }
  const width = Math.max(1, ...Array.from(path.matchAll(/`+/g), match => match[0].length + 1));
  const fence = '`'.repeat(width);
  const pad = path.endsWith('`') ? ' ' : '';
  return `${fence}${pad}${path}${pad}${fence}`;
}

const SOURCE_LABELS: Record<string, string> = {
  wikipedia: 'Wikipedia',
  arxiv: 'arXiv',
  pubmed: 'PubMed',
  doaj: 'DOAJ (Directory of Open Access Journals)',
  'semantic-scholar': 'Semantic Scholar',
  openalex: 'OpenAlex',
};

const DEFAULT_SOURCES = [
  { id: 'wikipedia', name: 'Wikipedia' },
  { id: 'arxiv', name: 'arXiv' },
  { id: 'pubmed', name: 'PubMed' },
  { id: 'doaj', name: 'DOAJ (Directory of Open Access Journals)' },
  { id: 'semantic-scholar', name: 'Semantic Scholar' },
  { id: 'openalex', name: 'OpenAlex' },
];

export function activate(ctx: {
  app: { pathname(): string };
  ui: { 
    openDialog(config: { title: string; onClose: () => void; content: (container: HTMLElement, signal: AbortSignal) => (() => void) | void }, options: { signal: AbortSignal }): { dispose: () => void };
    mountSettingsRows(container: HTMLElement, schema: { rows: Array<Record<string, unknown>> }, options: { signal: AbortSignal }): { update: (schema: { rows: Array<Record<string, unknown>> }) => void; dispose: () => void };
  };
  registerSubmissionInterceptor(interceptor: { id: string; intercept(input: unknown, context: unknown): Promise<unknown> }): () => void;
  call(name: string, input: unknown): Promise<unknown>;
  signal: AbortSignal;
  onNotification?(listener: (event: { pluginId: string; topic: string; data?: unknown }) => void): () => void;
}) {
  let armed: { route: string; composer: Element; launchedAt: number; opening: boolean } | undefined;
  let lastRoute = ctx.app.pathname();
  let item: HTMLButtonElement | undefined;
  let marked: HTMLButtonElement | undefined;
  let dialog: { dispose: () => void } | undefined;
  let updateOptions: (() => void) | undefined;
  let preferences = readPreferences();

  // Live attach progress banner state (one request at a time).
  let progressEl: HTMLElement | undefined;
  let progressTextEl: HTMLElement | undefined;
  let progressToken: string | undefined;
  let progressTimer: ReturnType<typeof setTimeout> | undefined;
  let progressOkNames: string[] = [];
  let progressFailedNames: string[] = [];
  let progressActive = false;

  function removeProgress() {
    if (progressTimer !== undefined) {
      clearTimeout(progressTimer);
      progressTimer = undefined;
    }
    progressEl?.remove();
    progressEl = undefined;
    progressTextEl = undefined;
    progressToken = undefined;
    progressActive = false;
  }

  function showProgress() {
    removeProgress();
    const el = document.createElement('div');
    el.setAttribute('data-testid', 'academic-sources-progress');
    el.setAttribute('role', 'status');
    el.className = 'lh-academic-sources-progress';
    const spinner = document.createElement('span');
    spinner.setAttribute('data-testid', 'academic-sources-progress-spinner');
    spinner.className = 'lh-academic-sources-progress-spinner';
    spinner.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    text.setAttribute('data-testid', 'academic-sources-progress-text');
    text.className = 'lh-academic-sources-progress-text';
    text.textContent = 'Planning search…';
    el.append(spinner, text);
    const composer = document.querySelector(COMPOSER);
    if (composer?.parentNode) {
      composer.parentNode.insertBefore(el, composer);
    } else {
      el.classList.add('lh-academic-sources-progress-floating');
      document.body.appendChild(el);
    }
    progressEl = el;
    progressTextEl = text;
    progressActive = true;
  }

  function settleProgress(token: string, succeeded: boolean, summary?: { ok: string[]; failed: string[] }) {
    if (token !== progressToken) return;
    progressActive = false;
    progressToken = undefined;
    const ok = summary?.ok ?? progressOkNames;
    const failed = summary?.failed ?? progressFailedNames;
    if (succeeded && failed.length && ok.length) {
      if (progressTextEl) progressTextEl.textContent = `${failed.join(', ')} unavailable — searched ${ok.join(', ')}`;
      progressEl?.setAttribute('data-state', 'warning');
      if (progressTimer !== undefined) clearTimeout(progressTimer);
      progressTimer = setTimeout(removeProgress, 2500);
    } else {
      removeProgress();
    }
  }

  const disposeProgress = ctx.onNotification?.((event) => {
    if (!event || event.topic !== 'attach-progress') return;
    const data = event.data;
    if (!data || typeof data !== 'object' || Array.isArray(data)) return;
    const update = data as Record<string, unknown>;
    if (!progressEl || !progressTextEl || update.token !== progressToken) return;
    switch (update.phase) {
      case 'planning':
        progressTextEl.textContent = 'Planning search…';
        break;
      case 'source-start':
        if (typeof update.sourceName === 'string') progressTextEl.textContent = `Searching ${update.sourceName}…`;
        break;
      case 'source-done':
        if (typeof update.sourceName === 'string') {
          if (typeof update.count === 'number') {
            progressTextEl.textContent = `${update.sourceName}: ${update.count} article(s)`;
            if (!progressOkNames.includes(update.sourceName)) progressOkNames.push(update.sourceName);
          } else {
            if (!progressFailedNames.includes(update.sourceName)) progressFailedNames.push(update.sourceName);
            if (typeof update.error === 'string') progressEl?.setAttribute('title', update.error);
          }
        }
        break;
      case 'writing':
        if (typeof update.fileCount === 'number') progressTextEl.textContent = `Preparing ${update.fileCount} files…`;
        break;
    }
  });

  function openOptions(anchor: HTMLButtonElement, route: string, composer: Element) {
    if (dialog) return;
    anchor.click();
    anchor.focus();
    dialog = ctx.ui.openDialog({
      title: 'Academic Sources',
      onClose() { dialog = undefined; },
      content(container, signal) {
        const heading = document.createElement('h2');
        heading.className = 'lh-academic-sources-dialog-title';
        heading.textContent = 'Academic Sources';
        
        // Progress container for search animation
        const progressContainer = document.createElement('div');
        progressContainer.setAttribute('data-search-progress', '');
        progressContainer.style.cssText = 'padding: 8px 0; font-size: 12px; color: var(--muted-foreground); min-height: 20px;';
        progressContainer.textContent = 'Ready';
        
        const fields = document.createElement('div');
        container.setAttribute('data-academic-sources-dialog', '');
        container.append(heading, progressContainer, fields);
        let rows: { update: (schema: { rows: Array<Record<string, unknown>> }) => void; dispose: () => void } | undefined;
        const publish = () => rows?.update(schema());
        const set = (patch: Partial<Preferences>) => {
          if (armed?.route !== route) return;
          preferences = { ...preferences, ...patch };
          try { window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(preferences)); } catch { /* prefer in-memory settings */ }
          publish();
        };
        const options = (values: (string | number)[]) => values.map(value => ({ value: String(value), label: String(value) }));
        
        const schema = () => {
          // Create toggle rows for each source (recreated each time to get current preferences)
          const sourceToggles = DEFAULT_SOURCES.map(source => ({
            key: `source:${source.id}`,
            type: 'toggle' as const,
            label: source.name,
            description: `Enable ${source.name} for search`,
            value: preferences.enabledSources.includes(source.id),
            onChange: (value: boolean) => {
              const newSources = value 
                ? [...preferences.enabledSources, source.id]
                : preferences.enabledSources.filter(id => id !== source.id);
              // Ensure at least one source is enabled
              if (newSources.length === 0) return;
              set({ enabledSources: newSources });
            }
          }));

          // Mirror URL inputs for sources that support mirrors
          const mirrorRows = DEFAULT_SOURCES
            .filter(s => s.id !== 'wikipedia') // Wikipedia doesn't have mirrors
            .map(source => ({
              key: `mirror:${source.id}`,
              type: 'text' as const,
              label: `${source.name} mirror URL`,
              description: `Custom API endpoint for ${source.name} (leave empty for default).`,
              value: preferences.mirrors[source.id] || '',
              onChange: (value: string) => {
                const mirrors = { ...preferences.mirrors };
                if (value.trim()) mirrors[source.id] = value.trim();
                else delete mirrors[source.id];
                set({ mirrors });
              }
            }));

          return { rows: [
          { 
            key: 'enabled', type: 'toggle', label: 'Enable Academic Sources', 
            description: 'Look up sources for your next message. Search terms are sent to enabled sources.',
            value: armed?.route === route, 
            onChange(value: boolean) {
              if (syncRoute() !== route) return;
              if (value && !armed) armed = { route, composer, launchedAt: 0, opening: false };
              if (!value) armed = undefined;
              reconcile();
              publish();
            } 
          },
          { 
            key: 'min', type: 'dropdown', label: 'Minimum searches', 
            description: 'The fewest distinct search terms the model must find before looking up articles.',
            value: String(preferences.min), 
            options: options(COUNTS.filter(n => n <= preferences.max)), 
            onChange(value: string) { set({ min: Number(value) }); } 
          },
          { 
            key: 'max', type: 'dropdown', label: 'Maximum searches', 
            description: 'The most distinct search terms to try.',
            value: String(preferences.max), 
            options: options(COUNTS.filter(n => n >= preferences.min)), 
            onChange(value: string) { set({ max: Number(value) }); } 
          },
          { 
            key: 'perSearch', type: 'dropdown', label: 'Articles per search', 
            description: 'How many unique articles to pull for each search term, before splitting files.',
            value: String(preferences.perSearch), 
            options: options(ARTICLE_COUNTS), 
            onChange(value: string) { set({ perSearch: Number(value) }); } 
          },
          { 
            key: 'split', type: 'toggle', label: 'Deconstruct files', 
            description: 'Save the introduction and each main section as separate Markdown files. Subsections stay with their parent.',
            value: preferences.split, 
            onChange(value: boolean) { set({ split: value }); } 
          },
          { 
            key: 'timeout', type: 'number', label: 'Timeout (seconds)', 
            description: 'Maximum time to wait for all sources to respond before giving up.',
            value: preferences.timeout,
            min: 30, max: 600, step: 10,
            onChange(value: number) { set({ timeout: value }); } 
          },
          { 
            key: 'enabledSourcesLabel', 
            type: 'text' as const, 
            label: 'Enabled Sources', 
            description: 'Toggle each source individually. At least one must be enabled.',
            value: '',
            onChange: () => {}
          },
          ...sourceToggles,
          ...mirrorRows,
        ].map(row => row.key === 'enabled' ? row : { ...row, disabled: armed?.route !== route }) };
        };
        rows = ctx.ui.mountSettingsRows(fields, schema(), { signal });
        updateOptions = publish;
        return () => {
          if (updateOptions === publish) updateOptions = undefined;
          rows?.dispose();
        };
      },
    }, { signal: ctx.signal });
  }

  function syncRoute(): string {
    const route = ctx.app.pathname();
    if (route !== lastRoute) {
      dialog?.dispose();
      dialog = undefined;
      const launchAge = Date.now() - (armed?.launchedAt ?? 0);
      if (armed?.route === lastRoute && OPENING_DRAFT(lastRoute) && launchAge < 120_000 && !OPENING_DRAFT(route) && hasNativeOpening(route)) {
        armed.route = route;
        armed.opening = true;
      } else {
        armed = undefined;
      }
      lastRoute = route;
    }
    return route;
  }

  function recordLaunch(event: Event) {
    const route = syncRoute();
    if (!armed || armed.route !== route || !OPENING_DRAFT(route)) return;
    const composer = (event.target as Element)?.closest?.(COMPOSER);
    if (composer !== armed.composer) return;
    if (event.type === 'submit' || (event instanceof KeyboardEvent && event.key === 'Enter' && !event.shiftKey && !event.isComposing && (event.target as Element)?.closest('[data-file-path-input]'))) {
      const draft = composer?.querySelector('[data-file-path-input]');
      if (draft?.getAttribute('data-empty') === 'false') armed.launchedAt = Date.now();
    }
  }

  function reconcile() {
    if (ctx.signal.aborted) return;
    const route = syncRoute();
    const anchors = [...document.querySelectorAll<HTMLButtonElement>(`${COMPOSER} ${ANCHOR}:not([aria-disabled="true"])`)];
    const anchor = anchors.find(button => button.getAttribute('aria-expanded') === 'true');
    const armedComposer = armed?.composer;
    const selectedAnchor = armed ? (armed.route === route ? anchors.find(button => !OPENING_DRAFT(route) || button.closest(COMPOSER) === armedComposer) : undefined) : undefined;
    if (marked !== selectedAnchor) {
      marked?.removeAttribute(ARMED);
      selectedAnchor?.setAttribute(ARMED, '');
      marked = selectedAnchor;
    }
    const menus = document.querySelectorAll(MENU);
    const menu = anchor && menus.length === 1 ? menus[0] : undefined;
    if (!menu || menu.querySelectorAll('button[role="menuitem"]:not(.lh-academic-sources-menu-item)').length !== 2) {
      item?.remove();
      return;
    }
    if (item?.parentElement !== menu) {
      item?.remove();
      item = document.createElement('button');
      item.type = 'button';
      item.setAttribute('role', 'menuitem');
      item.setAttribute('aria-haspopup', 'dialog');
      item.className = 'lh-academic-sources-menu-item';
      // Add indicator span for active state
      const indicator = document.createElement('span');
      indicator.className = 'lh-academic-sources-indicator';
      indicator.setAttribute('aria-hidden', 'true');
      item.append(indicator, 'Academic Sources…');
      item.addEventListener('click', () => {
        const current = syncRoute();
        const composer = anchor?.closest(COMPOSER);
        if (current !== route || !composer || !anchor?.isConnected || anchor.getAttribute('aria-expanded') !== 'true') return;
        openOptions(anchor, route, composer);
      });
      menu.append(item);
    }
    const isArmed = armed?.route === route;
    item.dataset.armed = String(isArmed);
    // Update indicator visibility via data attribute
    item.toggleAttribute('data-armed', isArmed);
  }

  const unregister = ctx.registerSubmissionInterceptor({
    id: 'academic-sources-attachment',
    async intercept(input: { type: string; content: { text: string } }, context: { sessionId: string; messages: Array<{ role: string }>; signal: AbortSignal; onAccepted: (callback: () => void) => void }) {
      if (input.type !== 'text' || !input.content.text.trim()) return;
      const route = syncRoute();
      const selection = armed;
      if (!selection || selection.route !== route || CHAT_ROUTE.exec(route)?.[1] !== context.sessionId) return;
      if (selection.opening && context.messages.some(message => message.role === 'user' || message.role === 'assistant')) {
        armed = undefined;
        reconcile();
        return;
      }
      context.signal.throwIfAborted();

      const token = globalThis.crypto?.randomUUID?.() ?? 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = Math.floor(Math.random() * 16);
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
      if (!progressActive) {
        progressOkNames = [];
        progressFailedNames = [];
        showProgress();
        progressToken = token;
      }

      let succeeded = false;
      let summary: { ok: string[]; failed: string[] } | undefined;
      try {
        const result = await ctx.call('attach', { text: input.content.text, ...preferences, sources: preferences.enabledSources, progressToken: token }) as { paths: string[]; progress?: { ok: string[]; failed: string[] } };
        context.signal.throwIfAborted();
        if (armed !== selection || syncRoute() !== route) throw new Error('Academic Sources was toggled off. Send again without it.');
        if (!Array.isArray(result?.paths) || !result.paths.length) throw new Error('Academic Sources did not return any attachment paths.');
        const references = result.paths.map(quotePath).join('\n');
        context.onAccepted(() => {
          if (armed === selection) { armed = undefined; reconcile(); updateOptions?.(); }
        });
        succeeded = true;
        summary = result.progress;
        return { ...input, content: { ...input.content, text: `${input.content.text}\n\n${references}` } };
      } finally {
        settleProgress(token, succeeded, summary);
      }
    },
  });

  const observer = new MutationObserver(reconcile);
  observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['aria-expanded'] });
  document.addEventListener('submit', recordLaunch, true);
  document.addEventListener('keydown', recordLaunch, true);
  reconcile();
  
  return () => {
    observer.disconnect();
    document.removeEventListener('submit', recordLaunch, true);
    document.removeEventListener('keydown', recordLaunch, true);
    unregister();
    disposeProgress?.();
    removeProgress();
    dialog?.dispose();
    dialog = undefined;
    item?.remove();
    marked?.removeAttribute(ARMED);
    armed = undefined;
  };
}