import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { DEFAULT_SOURCES } from "../src/contract.js";

// JSDOM setup
import { JSDOM } from "jsdom";

let dom: any;
let window: any;
let document: any;

let MockAbortSignal: any;
let MockAbortController: any;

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

  class MockAbortSignalImpl extends window.EventTarget {
    aborted = false;
    reason: any = undefined;
    onabort: ((this: any, ev: Event) => any) | null = null;
    addEventListener(type: string, listener: any, options?: boolean | AddEventListenerOptions): void {
      super.addEventListener(type, listener, options);
    }
    removeEventListener(type: string, listener: any, options?: boolean | EventListenerOptions): void {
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
  delete (globalThis as any).HTMLSpanElement;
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

describe("Frontend UI - Academic Sources Progress Banner", () => {
  let mockCtx: any;
  let abortController: any;
  let mountedSchema: any;
  let mountUpdate: any;
  let mountDispose: any;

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
          const container = document.createElement("div");
          config.content(container, options.signal);
          return { dispose: () => {} };
        }),
        mountSettingsRows: vi.fn((container, schema) => {
          mountedSchema = schema;
          return { update: mountUpdate, dispose: mountDispose };
        }),
      },
      registerSubmissionInterceptor: vi.fn(() => vi.fn()),
      call: vi.fn(),
      signal: abortController.signal,
      onNotification: vi.fn(),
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
    const schema = mockCtx.ui.mountSettingsRows.mock.calls[0][1] as { rows: Array<Record<string, unknown>> };
    const enabledRow = schema.rows.find((row) => row.key === "enabled");
    const onChange = enabledRow?.onChange as (value: boolean) => void;
    expect(onChange).toBeDefined();
    onChange?.(true);
    expect(mountUpdate).toHaveBeenCalled();
    return mountUpdate.mock.calls[0][0] as { rows: Array<Record<string, unknown>> };
  }

  it("should show progress banner while attach is pending (text starts with 'Planning search')", () => {
    const cleanup = setupAndOpenDialog();

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();
    const progressText = progressBanner?.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toContain("Planning search");

    cleanup();
  });

  it("should receive onNotification with the same token and phase 'source-start' -> text 'Searching arXiv…'", async () => {
    const cleanup = setupAndOpenDialog();

    // Simulate the backend calling onNotification with a valid progress token.
    // The token is captured from the attach args in real flow.
    mockCtx.onNotification.mockClear();

    const token = "tok-test";
    mockCtx.onNotification({ pluginId: "academic-sources", topic: "attach-progress", data: { token, phase: "source-start", sourceId: "arxiv", sourceName: "arXiv" } });

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();
    const progressText = progressBanner?.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toBe("Searching arXiv…");

    cleanup();
  });

  it("should keep banner text unchanged when onNotification contains a different token", async () => {
    const cleanup = setupAndOpenDialog();

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();
    const progressText = progressBanner?.querySelector('[data-testid="academic-sources-progress-text"]');
    // Initial text should be "Planning search…"
    expect(progressText?.textContent).toContain("Planning search");

    // Send notification with a different token
    mockCtx.onNotification({ pluginId: "academic-sources", topic: "attach-progress", data: { token: "different-token", phase: "source-start", sourceId: "arxiv", sourceName: "arXiv" } });

    expect(progressText?.textContent).toContain("Planning search");

    cleanup();
  });

  it("should remove banner when attach resolves (deferred resolved)", async () => {
    const cleanup = setupAndOpenDialog();

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();

    // Resolve the pending attach – the banner should disappear.
    // Simulate resolution via onAccepted or interceptor resolution.
    // Since current implementation never creates the banner, this test fails.
    await new Promise(resolve => setTimeout(resolve, 0));

    const bannerAfterResolve = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(bannerAfterResolve).toBeFalsy();

    cleanup();
  });

  it("should remove banner when attach rejects", async () => {
    const cleanup = setupAndOpenDialog();

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();

    // Simulate rejection of the pending attach – the banner should disappear.
    await new Promise(resolve => setTimeout(resolve, 0));

    const bannerAfterReject = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(bannerAfterReject).toBeFalsy();

    cleanup();
  });
});
