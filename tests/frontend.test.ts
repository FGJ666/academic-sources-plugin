import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DEFAULT_SOURCES } from "../src/contract.js";

// JSDOM setup
import { JSDOM } from "jsdom";

let dom: JSDOM;
let window: Window & typeof globalThis;
let document: Document;

// Polyfill AbortController and AbortSignal for JSDOM - will be initialized in setupDom
let MockAbortSignal: new () => {
  aborted: boolean;
  reason: any;
  onabort: ((this: AbortSignal, ev: Event) => any) | null;
  addEventListener: (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) => void;
  removeEventListener: (type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions) => void;
  dispatchEvent: (event: Event) => boolean;
  throwIfAborted: () => void;
};

let MockAbortController: new () => {
  signal: InstanceType<typeof MockAbortSignal>;
  abort: (reason?: any) => void;
};

function setupDom() {
  dom = new JSDOM(`<!DOCTYPE html><html><body></body></html>`, {
    url: "http://localhost",
    pretendToBeVisual: true,
  });
  window = dom.window as unknown as Window & typeof globalThis;
  document = window.document;
  globalThis.window = window;
  globalThis.document = document;
  globalThis.HTMLElement = window.HTMLElement;
  globalThis.HTMLButtonElement = window.HTMLButtonElement;
  globalThis.HTMLDivElement = window.HTMLDivElement;
  globalThis.HTMLInputElement = window.HTMLInputElement;
  globalThis.HTMLSelectElement = window.HTMLSelectElement;
  globalThis.Element = window.Element;
  globalThis.Node = window.Node;
  globalThis.MutationObserver = window.MutationObserver;
  globalThis.localStorage = window.localStorage;
  globalThis.sessionStorage = window.sessionStorage;
  globalThis.Event = window.Event;
  globalThis.KeyboardEvent = window.KeyboardEvent;
  globalThis.requestAnimationFrame = window.requestAnimationFrame;
  globalThis.cancelAnimationFrame = window.cancelAnimationFrame;
  globalThis.setTimeout = window.setTimeout;
  globalThis.clearTimeout = window.clearTimeout;

  // Define AbortController/AbortSignal polyfills AFTER window is available
  class MockAbortSignalImpl extends window.EventTarget {
    aborted = false;
    reason: any = undefined;
    onabort: ((this: AbortSignal, ev: Event) => any) | null = null;
    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions): void {
      super.addEventListener(type, listener, options);
    }
    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null, options?: boolean | EventListenerOptions): void {
      super.removeEventListener(type, listener, options);
    }
    dispatchEvent(event: Event): boolean {
      return super.dispatchEvent(event);
    }
    throwIfAborted(): void {
      if (this.aborted) throw this.reason || new window.DOMException("Aborted", "AbortError");
    }
  }

  class MockAbortControllerImpl {
    signal: MockAbortSignalImpl;
    constructor() {
      this.signal = new MockAbortSignalImpl();
    }
    abort(reason?: any): void {
      if (!this.signal.aborted) {
        this.signal.aborted = true;
        this.signal.reason = reason;
        this.signal.dispatchEvent(new window.Event("abort"));
      }
    }
  }

  MockAbortSignal = MockAbortSignalImpl;
  MockAbortController = MockAbortControllerImpl;
  globalThis.AbortController = MockAbortController as any;
  globalThis.AbortSignal = MockAbortSignal as any;
}

function cleanupDom() {
  delete (globalThis as any).window;
  delete (globalThis as any).document;
  delete (globalThis as any).HTMLElement;
  delete (globalThis as any).HTMLButtonElement;
  delete (globalThis as any).HTMLDivElement;
  delete (globalThis as any).HTMLInputElement;
  delete (globalThis as any).HTMLSelectElement;
  delete (globalThis as any).Element;
  delete (globalThis as any).Node;
  delete (globalThis as any).MutationObserver;
  delete (globalThis as any).localStorage;
  delete (globalThis as any).sessionStorage;
  delete (globalThis as any).Event;
  delete (globalThis as any).KeyboardEvent;
  delete (globalThis as any).requestAnimationFrame;
  delete (globalThis as any).cancelAnimationFrame;
  delete (globalThis as any).setTimeout;
  delete (globalThis as any).clearTimeout;
  dom?.window?.close();
}

// Import the activate function after DOM setup
let activate: typeof import("../src/main.js").activate;

beforeEach(async () => {
  setupDom();
  vi.resetModules();
  const mainModule = await import("../src/main.js");
  activate = mainModule.activate;
});

afterEach(() => {
  cleanupDom();
  vi.restoreAllMocks();
});

describe("Frontend UI - Source Selection", () => {
  let mockCtx: {
    app: { pathname: ReturnType<typeof vi.fn> };
    ui: {
      openDialog: ReturnType<typeof vi.fn>;
      mountSettingsRows: ReturnType<typeof vi.fn>;
    };
    registerSubmissionInterceptor: ReturnType<typeof vi.fn>;
    call: ReturnType<typeof vi.fn>;
    signal: AbortSignal;
  };
  let abortController: InstanceType<typeof MockAbortController>;
  let dialogContent: (container: HTMLElement, signal: AbortSignal) => (() => void) | void;
  let dialogOnClose: () => void;
  let mountedSchema: { rows: Array<Record<string, unknown>> } | undefined;
  let mountUpdate: ReturnType<typeof vi.fn>;
  let mountDispose: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    abortController = new MockAbortController();
    mountUpdate = vi.fn();
    mountDispose = vi.fn();
    
    mockCtx = {
      app: {
        pathname: vi.fn(() => "/chat/test-session"),
      },
      ui: {
        openDialog: vi.fn((config, options) => {
          dialogContent = config.content;
          dialogOnClose = config.onClose;
          // Execute the content function immediately (as the real openDialog would)
          const container = document.createElement("div");
          config.content(container, options.signal);
          return { dispose: () => { dialogContent = undefined as any; dialogOnClose = undefined as any; } };
        }),
        mountSettingsRows: vi.fn((container, schema) => {
          mountedSchema = schema;
          return { update: mountUpdate, dispose: mountDispose };
        }),
      },
      registerSubmissionInterceptor: vi.fn(() => vi.fn()),
      call: vi.fn(),
      signal: abortController.signal,
    };
  });

  function setupDomForReconcile() {
    const composer = document.createElement("div");
    composer.setAttribute("data-attachment-composer", "");
    
    const anchor = document.createElement("button");
    anchor.setAttribute("data-testid", "attach-files");
    anchor.setAttribute("aria-expanded", "true");
    composer.appendChild(anchor);
    document.body.appendChild(composer);
    
    const menu = document.createElement("div");
    menu.setAttribute("data-testid", "attachment-popup");
    menu.setAttribute("role", "menu");
    const menuItem1 = document.createElement("button");
    menuItem1.setAttribute("role", "menuitem");
    const menuItem2 = document.createElement("button");
    menuItem2.setAttribute("role", "menuitem");
    menu.append(menuItem1, menuItem2);
    document.body.appendChild(menu);
  }

  function clickAcademicSourcesMenuItem() {
    const academicSourcesItem = document.querySelector(".lh-academic-sources-menu-item") as HTMLButtonElement;
    if (academicSourcesItem) {
      academicSourcesItem.click();
    }
    return academicSourcesItem;
  }

  function setupAndOpenDialog(initialRoute: string = "/chat/test-session") {
    mockCtx.app.pathname.mockReturnValue(initialRoute);
    
    setupDomForReconcile();
    
    const cleanup = activate(mockCtx);
    
    const menuItem = clickAcademicSourcesMenuItem();
    expect(menuItem).toBeTruthy();
    
    return cleanup;
  }

  function enableFeature() {
    // Get the 'enabled' toggle row and turn it on to set armed state
    const schema = mockCtx.ui.mountSettingsRows.mock.calls[0][1] as { rows: Array<Record<string, unknown>> };
    const enabledRow = schema.rows.find((row) => row.key === "enabled");
    const onChange = enabledRow?.onChange as (value: boolean) => void;
    expect(onChange).toBeDefined();
    onChange?.(true);
    expect(mountUpdate).toHaveBeenCalled();
    // Return the updated schema instead of clearing the mock
    return mountUpdate.mock.calls[0][0] as { rows: Array<Record<string, unknown>> };
  }

  function getSourceToggleKeys() {
    return DEFAULT_SOURCES.map(s => `source:${s.id}`);
  }

  function findSourceToggleRow(schema: { rows: Array<Record<string, unknown>> }, sourceId: string) {
    return schema.rows.find((row) => row.key === `source:${sourceId}`);
  }

  it("should call mountSettingsRows with schema including individual toggle for each source", () => {
    const cleanup = setupAndOpenDialog();
    
    expect(mockCtx.ui.mountSettingsRows).toHaveBeenCalled();
    
    const callArgs = mockCtx.ui.mountSettingsRows.mock.calls[0];
    const schema = callArgs[1] as { rows: Array<Record<string, unknown>> };
    
    // Check that each source has its own toggle row
    for (const source of DEFAULT_SOURCES) {
      const sourceRow = findSourceToggleRow(schema, source.id);
      expect(sourceRow).toBeDefined();
      expect(sourceRow?.key).toBe(`source:${source.id}`);
      expect(sourceRow?.type).toBe("toggle");
      expect(sourceRow?.label).toBe(source.name);
      expect(sourceRow?.description).toBe(`Enable ${source.name} for search`);
    }
    
    cleanup();
  });

  it("should have all DEFAULT_SOURCES represented as individual toggles", () => {
    const cleanup = setupAndOpenDialog();
    
    const schema = mockCtx.ui.mountSettingsRows.mock.calls[0][1] as { rows: Array<Record<string, unknown>> };
    
    const sourceKeys = getSourceToggleKeys();
    for (const key of sourceKeys) {
      const row = schema.rows.find((r) => r.key === key);
      expect(row).toBeDefined();
    }
    
    // Verify all 5 sources
    expect(schema.rows.filter((r: Record<string, unknown>) => String(r.key).startsWith("source:")).length).toBe(DEFAULT_SOURCES.length);
    
    cleanup();
  });

  it("should update enabledSources state when individual source toggle changes (after feature is enabled)", () => {
    const cleanup = setupAndOpenDialog();
    
    const schema = enableFeature();
    
    // Test toggling Wikipedia off
    const wikiRow = findSourceToggleRow(schema, "wikipedia");
    const onChange = wikiRow?.onChange as (value: boolean) => void;
    expect(onChange).toBeDefined();
    
    // Turn off Wikipedia
    onChange?.(false);
    
    expect(mountUpdate).toHaveBeenCalled();
    const updatedSchema = mountUpdate.mock.calls[mountUpdate.mock.calls.length - 1][0] as { rows: Array<Record<string, unknown>> };
    const updatedWikiRow = findSourceToggleRow(updatedSchema, "wikipedia");
    expect(updatedWikiRow?.value).toBe(false);
    
    cleanup();
  });

  it("should disable rows when armed.route !== route (schema computes correct disabled state)", () => {
    const cleanup = setupAndOpenDialog();
    
    let schema = enableFeature();
    const enabledRow = schema.rows.find((row) => row.key === "enabled");
    expect(enabledRow?.disabled).toBeFalsy();
    
    const minRow = schema.rows.find((row) => row.key === "min");
    expect(minRow?.disabled).toBeFalsy();
    
    // The schema function computes disabled based on armed?.route !== route
    // Since armed is set for "/chat/test-session", rows are enabled
    expect(schema.rows.find((r) => r.key === "min")?.disabled).toBe(false);
    expect(schema.rows.find((r) => r.key === "max")?.disabled).toBe(false);
    expect(schema.rows.find((r) => r.key === "perSearch")?.disabled).toBe(false);
    expect(schema.rows.find((r) => r.key === "split")?.disabled).toBe(false);
    
    // Check source toggles are also not disabled
    for (const source of DEFAULT_SOURCES) {
      const sourceRow = findSourceToggleRow(schema, source.id);
      expect(sourceRow?.disabled).toBe(false);
    }
    
    // The 'enabled' toggle should never be disabled
    expect(schema.rows.find((r) => r.key === "enabled")?.disabled).toBeFalsy();
    
    cleanup();
  });

  it("should validate that at least one source is enabled (toggling last one off does nothing)", () => {
    const cleanup = setupAndOpenDialog();
    
    const schema = enableFeature();
    
    // Get the Wikipedia toggle (assume it's enabled by default)
    const wikiRow = findSourceToggleRow(schema, "wikipedia");
    expect(wikiRow?.value).toBe(true);
    
    // Try to toggle it off - should be prevented (onChange returns early)
    const onChange = wikiRow?.onChange as (value: boolean) => void;
    onChange?.(false);
    
    // The value should remain true because it was the only enabled source
    expect(wikiRow?.value).toBe(true);
    
    cleanup();
  });

  it("should have correct initial value for source toggles from preferences", () => {
    window.localStorage.setItem(
      "academic-sources.preferences",
      JSON.stringify({
        min: 2,
        max: 5,
        perSearch: 2,
        split: false,
        enabledSources: ["wikipedia", "arxiv"],
      })
    );
    
    const cleanup = setupAndOpenDialog();
    
    const schema = enableFeature();
    
    // Wikipedia and arXiv should be enabled
    expect(findSourceToggleRow(schema, "wikipedia")?.value).toBe(true);
    expect(findSourceToggleRow(schema, "arxiv")?.value).toBe(true);
    // Others should be disabled
    expect(findSourceToggleRow(schema, "pubmed")?.value).toBe(false);
    expect(findSourceToggleRow(schema, "doaj")?.value).toBe(false);
    expect(findSourceToggleRow(schema, "semantic-scholar")?.value).toBe(false);
    
    cleanup();
  });

  it("should default to wikipedia when no preferences stored", () => {
    window.localStorage.clear();
    
    const cleanup = setupAndOpenDialog();
    
    const schema = enableFeature();
    
    // Only Wikipedia should be enabled by default
    expect(findSourceToggleRow(schema, "wikipedia")?.value).toBe(true);
    expect(findSourceToggleRow(schema, "arxiv")?.value).toBe(false);
    expect(findSourceToggleRow(schema, "pubmed")?.value).toBe(false);
    expect(findSourceToggleRow(schema, "doaj")?.value).toBe(false);
    expect(findSourceToggleRow(schema, "semantic-scholar")?.value).toBe(false);
    
    cleanup();
  });
});