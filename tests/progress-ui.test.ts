import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { JSDOM } from "jsdom";
import { clearTimeout as nativeClearTimeout } from "node:timers";

let dom: any;
let window: any;
let document: any;

let MockAbortSignal: any;
let MockAbortController: any;

// Capture the native timer before setupDom() swaps globalThis.setTimeout for
// jsdom's window.setTimeout (which recurses through jsdom's own timer internals).
const nativeSetTimeout = globalThis.setTimeout;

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
  let resolveAttach: ((value: any) => void) | undefined;
  let rejectAttach: ((reason: any) => void) | undefined;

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

    mockCtx.call.mockImplementation((name: string) => {
      if (name === "attach") {
        return new Promise<void>((res, rej) => {
          resolveAttach = res;
          rejectAttach = rej;
        });
      }
      return Promise.resolve({});
    });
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

  function enableFeature() {
    const schema = mockCtx.ui.mountSettingsRows.mock.calls[0][1] as { rows: Array<Record<string, unknown>> };
    const enabledRow = schema.rows.find((row) => row.key === "enabled");
    const onChange = enabledRow?.onChange as (value: boolean) => void;
    expect(onChange).toBeDefined();
    onChange?.(true);
    expect(mountUpdate).toHaveBeenCalled();
  }

  function setupAndOpenDialog(initialRoute: string = "/chat/test-session") {
    mockCtx.app.pathname.mockReturnValue(initialRoute);
    setupDomForReconcile();
    const cleanup = activate(mockCtx);
    const menuItem = clickAcademicSourcesMenuItem();
    expect(menuItem).toBeTruthy();
    enableFeature();
    return cleanup;
  }

  async function triggerAttach() {
    // Grab the interceptor that the plugin registered during activate()
    const config = mockCtx.registerSubmissionInterceptor.mock.calls.at(-1)?.[0];
    expect(config).toBeDefined();
    expect(typeof config.intercept).toBe("function");

    // Fire a text submission. Since `call('attach')` returns a non-resolving promise,
    // the interceptor stays pending and the banner should be visible.
    const pending = config.intercept(
      { type: "text", content: { text: "test query" } },
      {
        sessionId: "test-session",
        messages: [],
        signal: new MockAbortSignal(),
        onAccepted: () => {},
      }
    );

    // Give the interceptor a tick to start the attach call
    await new Promise((resolve) => nativeSetTimeout(resolve, 0));
    // Return the still-pending attach promise wrapped, so callers that only need
    // the tick can `await triggerAttach()` without awaiting the deferred attach.
    return { pending };
  }

  it("should show progress banner while attach is pending (text starts with 'Planning search')", async () => {
    const cleanup = setupAndOpenDialog();
    await triggerAttach();

    const progressBanner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressBanner).toBeTruthy();
    const progressText = progressBanner?.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toContain("Planning search");

    cleanup();
  });

  it("should receive onNotification with the same token and phase 'source-start' -> text 'Searching arXiv…'", async () => {
    const cleanup = setupAndOpenDialog();
    await triggerAttach();

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

    // Capture the token the frontend actually passed into the attach call
    const attachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
    const token = attachArgs?.progressToken;
    expect(typeof token).toBe("string");

    // The plugin registers a listener with ctx.onNotification(listener).
    const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    listener({
      pluginId: "academic-sources",
      topic: "attach-progress",
      data: { token, phase: "source-start", sourceId: "arxiv", sourceName: "arXiv" },
    });

    const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toBe("Searching arXiv…");

    cleanup();
  });

  it("should keep banner text unchanged when onNotification contains a different token", async () => {
    const cleanup = setupAndOpenDialog();
    await triggerAttach();

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

    const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toContain("Planning search");

    const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    listener({
      pluginId: "academic-sources",
      topic: "attach-progress",
      data: { token: "different-token", phase: "source-start", sourceId: "arxiv", sourceName: "arXiv" },
    });

    expect(progressText?.textContent).toContain("Planning search");

    cleanup();
  });

  it("should remove banner when attach resolves (deferred resolved)", async () => {
    const cleanup = setupAndOpenDialog();
    const { pending } = await triggerAttach();

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

    resolveAttach!({ paths: ["/tmp/x.md"] });
    await pending;
    await new Promise((resolve) => nativeSetTimeout(resolve, 0));

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeFalsy();

    cleanup();
  });

  it("should remove banner when attach rejects", async () => {
    const cleanup = setupAndOpenDialog();
    const { pending } = await triggerAttach();

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

    rejectAttach!(new Error("boom"));
    await expect(pending).rejects.toThrow("boom");
    await new Promise((resolve) => nativeSetTimeout(resolve, 0));

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeFalsy();

    cleanup();
  });

  it("maps source-done to an article count", async () => {
    const cleanup = setupAndOpenDialog();
    await triggerAttach();

    const attachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
    const token = attachArgs?.progressToken;
    expect(typeof token).toBe("string");

    const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    listener({
      pluginId: "academic-sources",
      topic: "attach-progress",
      data: { token, phase: "source-done", sourceId: "arxiv", sourceName: "arXiv", count: 3 },
    });

    const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toBe("arXiv: 3 article(s)");

    cleanup();
  });

  it("maps writing to a file count", async () => {
    const cleanup = setupAndOpenDialog();
    await triggerAttach();

    const attachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
    const token = attachArgs?.progressToken;
    expect(typeof token).toBe("string");

    const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    listener({
      pluginId: "academic-sources",
      topic: "attach-progress",
      data: { token, phase: "writing", fileCount: 4 },
    });

    const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
    expect(progressText?.textContent).toBe("Preparing 4 files…");

    cleanup();
  });

  it("shows a partial-failure warning and auto-dismisses after 2.5s", async () => {
    const cleanup = setupAndOpenDialog();
    try {
      const { pending } = await triggerAttach();

      expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

      const attachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
      const token = attachArgs?.progressToken;
      expect(typeof token).toBe("string");

      const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
      expect(typeof listener).toBe("function");

      listener({
        pluginId: "academic-sources",
        topic: "attach-progress",
        data: { token, phase: "source-done", sourceId: "arxiv", sourceName: "arXiv", error: "arXiv returned HTTP 500" },
      });
      listener({
        pluginId: "academic-sources",
        topic: "attach-progress",
        data: { token, phase: "source-done", sourceId: "wikipedia", sourceName: "Wikipedia", count: 2 },
      });

      // jsdom's window.setTimeout calls back into the global setTimeout, so
      // installing fake timers while globalThis.setTimeout === window.setTimeout
      // recurses (and the plugin's own setTimeout(removeProgress, 2500) would too).
      // Swap in the real native timers first, then fake setTimeout/clearTimeout so
      // we can step across the 2.5s auto-dismiss boundary.
      globalThis.setTimeout = nativeSetTimeout as any;
      globalThis.clearTimeout = nativeClearTimeout as any;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        resolveAttach!({ paths: ["/tmp/x.md"], progress: { ok: ["Wikipedia"], failed: ["arXiv"] } });
        await pending;
        await new Promise((resolve) => nativeSetTimeout(resolve, 0));

        const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
        const banner = document.querySelector('[data-testid="academic-sources-progress"]');
        expect(progressText?.textContent).toBe("arXiv unavailable — searched Wikipedia");
        expect(banner?.getAttribute("data-state")).toBe("warning");

        vi.advanceTimersByTime(2499);
        expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

        vi.advanceTimersByTime(1);
        expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeFalsy();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      cleanup();
    }
  });

  it("derives the partial-failure warning from the attach result, not notification order", async () => {
    const cleanup = setupAndOpenDialog();
    const { pending } = await triggerAttach();

    expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeTruthy();

    const attachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
    const token = attachArgs?.progressToken;
    expect(typeof token).toBe("string");

    const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
    expect(typeof listener).toBe("function");

    // Only the planning notification — no source-done events at all. The warning
    // can therefore only be produced from the attach result's progress summary.
    listener({
      pluginId: "academic-sources",
      topic: "attach-progress",
      data: { token, phase: "planning" },
    });

    // jsdom's window.setTimeout calls back into the global setTimeout; swap in the
    // native timers so a real (non-recursing) auto-dismiss timer can be scheduled
    // once the implementation derives the warning from the attach result.
    globalThis.setTimeout = nativeSetTimeout as any;
    globalThis.clearTimeout = nativeClearTimeout as any;

    resolveAttach!({ paths: ["/tmp/x.md"], progress: { ok: ["Wikipedia"], failed: ["arXiv"] } });
    await pending;
    await new Promise((resolve) => nativeSetTimeout(resolve, 0));

    const progressText = document.querySelector('[data-testid="academic-sources-progress-text"]');
    const banner = document.querySelector('[data-testid="academic-sources-progress"]');
    expect(progressText?.textContent).toBe("arXiv unavailable — searched Wikipedia");
    expect(banner?.getAttribute("data-state")).toBe("warning");

    cleanup();
  });

  it("starts a fresh banner for a new request while a partial-failure warning is still lingering", async () => {
    const cleanup = setupAndOpenDialog();
    try {
      const listener = mockCtx.onNotification.mock.calls.at(-1)?.[0];
      expect(typeof listener).toBe("function");

      // --- First interception: leave a partial-failure warning on screen ---
      const first = await triggerAttach();
      const firstAttachArgs = mockCtx.call.mock.calls.find((c: any[]) => c[0] === "attach")?.[1] as any;
      const firstToken = firstAttachArgs?.progressToken;
      expect(typeof firstToken).toBe("string");

      listener({
        pluginId: "academic-sources",
        topic: "attach-progress",
        data: { token: firstToken, phase: "source-done", sourceId: "arxiv", sourceName: "arXiv", error: "arXiv returned HTTP 500" },
      });
      listener({
        pluginId: "academic-sources",
        topic: "attach-progress",
        data: { token: firstToken, phase: "source-done", sourceId: "wikipedia", sourceName: "Wikipedia", count: 2 },
      });

      // Swap in the native timers before faking so the 2.5s auto-dismiss timer does
      // not recurse through jsdom's window.setTimeout, and can be controlled.
      globalThis.setTimeout = nativeSetTimeout as any;
      globalThis.clearTimeout = nativeClearTimeout as any;
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      try {
        resolveAttach!({ paths: ["/tmp/x.md"], progress: { ok: ["Wikipedia"], failed: ["arXiv"] } });
        await first.pending;
        await new Promise((resolve) => nativeSetTimeout(resolve, 0));

        const warningBanner = document.querySelector('[data-testid="academic-sources-progress"]');
        expect(warningBanner?.getAttribute("data-state")).toBe("warning");
        expect(document.querySelector('[data-testid="academic-sources-progress-text"]')?.textContent)
          .toBe("arXiv unavailable — searched Wikipedia");

        // Deliberately do NOT advance 2500ms: the warning banner is still lingering.

        // --- Second interception while the warning lingers ---
        const second = await triggerAttach();
        const secondAttachArgs = mockCtx.call.mock.calls.filter((c: any[]) => c[0] === "attach").at(-1)?.[1] as any;
        const secondToken = secondAttachArgs?.progressToken;
        expect(typeof secondToken).toBe("string");
        expect(secondToken).not.toBe(firstToken);

        // A brand-new request must start a fresh banner (not reuse the warning one).
        const freshBanner = document.querySelector('[data-testid="academic-sources-progress"]');
        expect(document.querySelector('[data-testid="academic-sources-progress-text"]')?.textContent).toBe("Planning search…");
        expect(freshBanner?.getAttribute("data-state")).not.toBe("warning");

        // The new request's notifications must be accepted (carry the new token).
        listener({
          pluginId: "academic-sources",
          topic: "attach-progress",
          data: { token: secondToken, phase: "source-start", sourceName: "arXiv" },
        });
        expect(document.querySelector('[data-testid="academic-sources-progress-text"]')?.textContent).toBe("Searching arXiv…");

        // Resolving the new request removes its banner.
        resolveAttach!({ paths: ["/tmp/y.md"], progress: { ok: ["arXiv"], failed: [] } });
        await second.pending;
        await new Promise((resolve) => nativeSetTimeout(resolve, 0));

        expect(document.querySelector('[data-testid="academic-sources-progress"]')).toBeFalsy();
      } finally {
        vi.useRealTimers();
      }
    } finally {
      cleanup();
    }
  });
});
