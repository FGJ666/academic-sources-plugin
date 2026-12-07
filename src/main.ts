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

interface Preferences {
  min: number;
  max: number;
  perSearch: number;
  split: boolean;
  enabledSources: string[];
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
      };
    }
  } catch { /* storage is optional */ }
  return { min: 1, max: 3, perSearch: 1, split: true, enabledSources: ['wikipedia'] };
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
};

const DEFAULT_SOURCES = [
  { id: 'wikipedia', name: 'Wikipedia' },
  { id: 'arxiv', name: 'arXiv' },
  { id: 'pubmed', name: 'PubMed' },
  { id: 'doaj', name: 'DOAJ (Directory of Open Access Journals)' },
  { id: 'semantic-scholar', name: 'Semantic Scholar' },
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
}) {
  let armed: { route: string; composer: Element; launchedAt: number; opening: boolean } | undefined;
  let lastRoute = ctx.app.pathname();
  let item: HTMLButtonElement | undefined;
  let marked: HTMLButtonElement | undefined;
  let dialog: { dispose: () => void } | undefined;
  let updateOptions: (() => void) | undefined;
  let preferences = readPreferences();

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
        const fields = document.createElement('div');
        container.append(heading, fields);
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
            key: 'enabledSourcesLabel', 
            type: 'text' as const, 
            label: 'Enabled Sources', 
            description: 'Toggle each source individually. At least one must be enabled.',
            value: '',
            onChange: () => {}
          },
          ...sourceToggles,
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
      item.textContent = 'Academic Sources…';
      item.addEventListener('click', () => {
        const current = syncRoute();
        const composer = anchor?.closest(COMPOSER);
        if (current !== route || !composer || !anchor?.isConnected || anchor.getAttribute('aria-expanded') !== 'true') return;
        openOptions(anchor, route, composer);
      });
      menu.append(item);
    }
    const checked = String(armed?.route === route);
    if (item.dataset.enabled !== checked) item.dataset.enabled = checked;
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
      const result = await ctx.call('attach', { text: input.content.text, ...preferences }) as { paths: string[] };
      context.signal.throwIfAborted();
      if (armed !== selection || syncRoute() !== route) throw new Error('Academic Sources was toggled off. Send again without it.');
      if (!Array.isArray(result?.paths) || !result.paths.length) throw new Error('Academic Sources did not return any attachment paths.');
      const references = result.paths.map(quotePath).join('\n');
      context.onAccepted(() => {
        if (armed === selection) { armed = undefined; reconcile(); updateOptions?.(); }
      });
      return { ...input, content: { ...input.content, text: `${input.content.text}\n\n${references}` } };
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
    dialog?.dispose();
    dialog = undefined;
    item?.remove();
    marked?.removeAttribute(ARMED);
    armed = undefined;
  };
}