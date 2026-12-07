import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { mkdtemp, rm, mkdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { activate, ActivationContext } from "../src/backend.js";

interface MockContext extends Partial<ActivationContext> {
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
}

function createMockContext(tempDir: string): MockContext {
  const abortController = new AbortController();
  const ctx: MockContext = {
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
  };
  return ctx;
}

function createXmlResponse(xml: string) {
  return () => new Response(xml, { headers: { "Content-Type": "application/xml" } });
}

function createWikipediaResponse(data: any) {
  return () => new Response(JSON.stringify(data), { headers: { "Content-Type": "application/json" } });
}

async function setupAttachTest(
  tempDir: string,
  fetcher: ReturnType<typeof vi.fn>,
  plannerResponse?: any
) {
  const ctx = createMockContext(tempDir);
  let attachHandler: (input: unknown, signal: AbortSignal) => Promise<unknown>;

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
    content: [{ type: "text", text: '["machine learning", "neural networks"]' }],
  });

  ctx.call!.mockImplementation(async (name: string) => {
    if (name === "attach") throw new Error("attach should not be called via ctx.call");
    return {};
  });

  await activate(ctx as ActivationContext, fetcher);

  return { ctx, attachHandler: attachHandler! };
}

describe("Per-source failure reporting", () => {
  let tempDir: string;

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), `academic-sources-error-test-${Date.now()}-${Math.random().toString(36).slice(2)}-`));
  });

  afterEach(async () => {
    await rm(tempDir, { recursive: true, force: true });
  });

  it("should reject with per-source error message when arXiv returns HTTP 500", async () => {
    const fetcher = vi.fn().mockImplementation(async (url: string | URL) => {
      const urlStr = url.toString();
      if (urlStr.includes("export.arxiv.org") || urlStr.includes("arxiv")) {
        return new Response("Internal Server Error", { status: 500 });
      }
      return new Response("", { status: 200 });
    });

    const plannerResponse = {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    };

    const { attachHandler } = await setupAttachTest(tempDir, fetcher, plannerResponse);

    await expect(attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv"],
    }, new AbortController().signal)).rejects.toThrow(/arXiv.*HTTP 500/i);
    await expect(attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv"],
    }, new AbortController().signal)).rejects.toThrow(/arXiv/);
  });

  it("should resolve with paths when arXiv fails but Wikipedia succeeds (partial success)", async () => {
    const fetcher = vi.fn().mockImplementation(async (url: string | URL) => {
      const urlStr = url.toString();
      if (urlStr.includes("export.arxiv.org") || urlStr.includes("arxiv")) {
        return new Response("Internal Server Error", { status: 500 });
      }
      if (urlStr.includes("wikipedia.org")) {
        if (urlStr.includes("generator=search")) {
          return createWikipediaResponse({ query: { pages: [{ pageid: 1, ns: 0, title: "Test Article", index: 1 }] } })();
        }
        if (urlStr.includes("pageids=1")) {
          return createWikipediaResponse({ query: { pages: [{ pageid: 1, title: "Test Article", extract: "Test content from Wikipedia" }] } })();
        }
      }
      return new Response("", { status: 200 });
    });

    const plannerResponse = {
      stopReason: "stop",
      content: [{ type: "text", text: '["test query"]' }],
    };

    const { attachHandler } = await setupAttachTest(tempDir, fetcher, plannerResponse);

    const result = await attachHandler!({
      text: "test query",
      min: 1,
      max: 1,
      perSearch: 1,
      split: false,
      sources: ["arxiv", "wikipedia"],
    }, new AbortController().signal);

    expect(result).toHaveProperty("paths");
    expect(Array.isArray((result as any).paths)).toBe(true);
    expect((result as any).paths.length).toBeGreaterThan(0);
  });
});