import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { activate, ActivationContext } from "../src/backend.js";

interface MockContextEvents extends Partial<ActivationContext> {
  inference: {
    catalog: ReturnType<typeof vi.fn>;
    complete: ReturnType<typeof vi.fn>;
  };
  call: ReturnType<typeof vi.fn>;
  dataDirectory: string;
  registerInstructions: ReturnType<typeof vi.fn>;
  handle: ReturnType<typeof vi.fn>;
  registerSubmissionInterceptor: ReturnType<typeof vi.fn>;
  signal: AbortSignal;
  manifest: { version: string };
  events: { emit: ReturnType<typeof vi.fn>; on: ReturnType<typeof vi.fn> };
}

function createMockContextEvents(tempDir: string): MockContextEvents {
  const abortController = new AbortController();
  const ctx: MockContextEvents = {
    manifest: { version: "0.1.0" },
    dataDirectory: tempDir,
    inference: {
      catalog: vi.fn(),
      complete: vi.fn(),
    },
    call: vi.fn(),
    registerInstructions: vi.fn(),
    handle: vi.fn(),
    registerSubmissionInterceptor: vi.fn(),
    signal: abortController.signal,
    events: {
      emit: vi.fn(),
      on: vi.fn(),
    },
  };
  return ctx;
}

async function setupAttachProgressTest(
  tempDir: string,
  fetcher: ReturnType<typeof vi.fn>,
  plannerResponse?: any
) {
  const ctx = createMockContextEvents(tempDir);
  let attachHandler: ((input: unknown, signal: AbortSignal) => Promise<unknown>) | undefined;

  ctx.handle!.mockImplementation((name: string, handler: Function) => {
    if (name === "attach") {
      attachHandler = handler as (input: unknown, signal: AbortSignal) => Promise<unknown>;
    }
  });

  ctx.inference.catalog!.mockResolvedValue({
    slots: {
      cheap: {
        model: { provider: "test", name: "test-model" },
        thinkingLevel: "low",
      },
    },
  });

  ctx.inference.complete!.mockResolvedValue(plannerResponse || {
    stopReason: "stop",
    content: [{ type: "text", text: '["test query"]' }],
  });

  ctx.call!.mockImplementation(async (name: string) => {
    if (name === "attach") throw new Error("attach should not be called via ctx.call");
    return {};
  });

  await activate(ctx as ActivationContext, fetcher);
  return { ctx, attachHandler: attachHandler! };
}

// Helper: a fetcher that returns a 2‑entry Atom feed for arXiv and a valid Wikipedia response
function arXivWithTwoEntries() {
  return vi.fn().mockImplementation(async (url: string | URL) => {
    const urlStr = url.toString();
    if (urlStr.includes("export.arxiv.org")) {
      return new Response(
        `<?xml version="1.0" encoding="UTF-8"?>
        <feed xmlns="http://www.w3.org/2005/Atom">
          <entry><id>arxiv:1234.5678</id><title>Test Article 1</title><summary>Summary 1</summary></entry>
          <entry><id>arxiv:8765.4321</id><title>Test Article 2</title><summary>Summary 2</summary></entry>
        </feed>`,
        { headers: { "Content-Type": "application/xml" } }
      );
    }
    if (urlStr.includes("wikipedia.org")) {
      // Return the search result JSON that the Wikipedia client expects
      return new Response(
        JSON.stringify({
          query: {
            pages: [{ pageid: 1, ns: 0, title: "Test Article", index: 1 }],
          },
        }),
        { headers: { "Content-Type": "application/json" } }
      );
    }
    return new Response("", { status: 200 });
  });
}

function arXiv500AndWikipediaValid() {
  return vi.fn().mockImplementation(async (url: string | URL) => {
    const urlStr = url.toString();
    if (urlStr.includes("export.arxiv.org") || urlStr.includes("arxiv")) {
      return new Response("Internal Server Error", { status: 500 });
    }
    if (urlStr.includes("wikipedia.org")) {
      if (urlStr.includes("generator=search")) {
        return new Response(
          JSON.stringify({
            query: {
              pages: [{ pageid: 1, ns: 0, title: "Test Article", index: 1 }],
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }
      if (urlStr.includes("pageids=1")) {
        return new Response(
          JSON.stringify({
            query: {
              pages: [{ pageid: 1, title: "Test Article", extract: "Test content from Wikipedia" }],
            },
          }),
          { headers: { "Content-Type": "application/json" } }
        );
      }
    }
    return new Response("", { status: 200 });
  });
}

describe("Academic Sources attach progress indicator (backend)", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), `academic-progress-test-${Date.now()}-${Math.random().toString(36).slice(2)}-`));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should emit planning, source-start, source-done phases with progressToken", async () => {
    const fetcher = arXivWithTwoEntries();
    const { ctx, attachHandler } = await setupAttachProgressTest(tempDir, fetcher, {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    });

    await expect(
      attachHandler!({
        text: "test query",
        min: 1,
        max: 1,
        perSearch: 1,
        split: false,
        sources: ["arxiv"],
        progressToken: "tok-1",
      }, new AbortController().signal)
    ).resolves.toBeTruthy(); // attach should succeed, we just need the emit calls

    const emitCalls = ctx.events.emit.mock.calls;
    expect(emitCalls.length).toBe(4);
    // First call: planning
    expect(emitCalls[0][0]).toBe("attach-progress");
    expect(emitCalls[0][1]).toEqual({ token: "tok-1", phase: "planning" });
    // Second call: source-start
    expect(emitCalls[1][0]).toBe("attach-progress");
    expect(emitCalls[1][1]).toEqual({ token: "tok-1", phase: "source-start", sourceId: "arxiv", sourceName: "arXiv" });
    // Third call: source-done
    expect(emitCalls[2][0]).toBe("attach-progress");
    expect(emitCalls[2][1]).toEqual({ token: "tok-1", phase: "source-done", sourceId: "arxiv", sourceName: "arXiv", count: 1 });
    // Fourth call: writing (emitted once before the article files are written)
    expect(emitCalls[3][0]).toBe("attach-progress");
    expect(emitCalls[3][1]).toEqual({ token: "tok-1", phase: "writing", fileCount: 1 });
  });

  it("should emit error payload when arxiv returns HTTP 500", async () => {
    const fetcher = arXiv500AndWikipediaValid();
    const { ctx, attachHandler } = await setupAttachProgressTest(tempDir, fetcher, {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    });

    await expect(
      attachHandler!({
        text: "test query",
        min: 1,
        max: 1,
        perSearch: 1,
        split: false,
        sources: ["arxiv"],
        progressToken: "tok-2",
      }, new AbortController().signal)
    ).rejects.toThrow(/arXiv.*HTTP 500/i);

    const emitCalls = ctx.events.emit.mock.calls;
    const sourceDoneCall = emitCalls.find(c => c[0] === "attach-progress" && c[1].phase === "source-done");
    expect(sourceDoneCall).toBeDefined();
    expect(sourceDoneCall![1].error).toContain("HTTP 500");
  });

  it("should not emit any events when attach called without progressToken", async () => {
    const fetcher = arXivWithTwoEntries();
    const { ctx, attachHandler } = await setupAttachProgressTest(tempDir, fetcher, {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    });

    // Sanity control: with a token the backend must emit progress phases, so the
    // "no token => no events" assertion below is actually falsifiable.
    await attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv"],
      progressToken: "tok-control",
    }, new AbortController().signal);
    expect(ctx.events.emit).toHaveBeenCalledWith("attach-progress", expect.anything());

    ctx.events.emit.mockClear();

    // Call attach without progressToken; the backend ignores it, so attach should succeed
    const result = await attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv"],
    }, new AbortController().signal);

    expect(result).toBeDefined();

    const emitCalls = ctx.events.emit.mock.calls;
    expect(emitCalls.length).toBe(0);
  });

  it("should emit source-done for both arxiv (500) and wikipedia (valid) with correct counts", async () => {
    const fetcher = arXiv500AndWikipediaValid();
    const { ctx, attachHandler } = await setupAttachProgressTest(tempDir, fetcher, {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    });

    const result = await attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv", "wikipedia"],
      progressToken: "tok-3",
    }, new AbortController().signal);

    expect(result).toBeDefined();

    const emitCalls = ctx.events.emit.mock.calls;
    // source-done for arxiv with error
    const arxivDone = emitCalls.find(c => c[0] === 'attach-progress' && (c[1] as any).phase === 'source-done' && (c[1] as any).sourceId === 'arxiv');
    expect(arxivDone).toBeDefined();
    expect(arxivDone![1].error).toContain("HTTP 500");
    // source-done for wikipedia with count >= 1
    const wikiDone = emitCalls.find(c => c[0] === 'attach-progress' && (c[1] as any).phase === 'source-done' && (c[1] as any).sourceId === 'wikipedia');
    expect(wikiDone).toBeDefined();
    expect(wikiDone![1].count).toBeGreaterThanOrEqual(1);
  });

  it("includes the per-source progress summary in the attach result", async () => {
    const fetcher = arXiv500AndWikipediaValid();
    const { attachHandler } = await setupAttachProgressTest(tempDir, fetcher, {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    });

    const result = await attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv", "wikipedia"],
      progressToken: "tok-4",
    }, new AbortController().signal) as { progress?: { ok: string[]; failed: string[] } };

    expect(result.progress).toEqual({ ok: ["Wikipedia"], failed: ["arXiv"] });
  });
});
