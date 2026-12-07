import { describe, it, expect, vi } from 'vitest';
import { createArxivClient } from '../src/backend.js';

describe('arXiv request URL construction', () => {
  const signal = new AbortController().signal;
  const opts = { split: true, perSearch: 1, maxResults: 5 };

  const sampleXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2401.12345v1</id>
    <title>   Transformer   Attention   Mechanism   for   Natural   Language   Processing   </title>
    <summary>This paper explores attention mechanisms.</summary>
    <author><name>Author One</name></author>
    <author><name>Author Two</name></author>
    <author><name>Author Three</name></author>
    <category term="cs.CL"/>
    <category term="cs.LG"/>
    <published>2024-01-15T00:00:00Z</published>
  </entry>
  <entry>
    <id>http://arxiv.org/abs/2401.12346v1</id>
    <title>Second Paper Title</title>
    <summary>Another abstract.</summary>
    <author><name>Author A</name></author>
    <category term="cs.AI"/>
    <published>2024-01-16T00:00:00Z</published>
  </entry>
</feed>`;

  const emptyXml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
</feed>`;

  it('encodes search_query exactly once', async () => {
    const captured: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      captured.push(input instanceof URL ? input.toString() : String(input));
      return new Response(sampleXml, { status: 200, headers: { 'content-type': 'application/xml' } });
    });

    const client = createArxivClient(fetcher);
    await client.search(['transformer attention mechanism'], signal, opts);

    const u = new URL(captured[0]);
    const searchQuery = u.searchParams.get('search_query');
    expect(searchQuery).toBe('all:transformer attention mechanism');
    expect(captured[0]).not.toContain('%2520');
    expect(captured[0]).not.toContain('%25');
  });

  it('uses https by default', async () => {
    const captured: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      captured.push(input instanceof URL ? input.toString() : String(input));
      return new Response(sampleXml, { status: 200, headers: { 'content-type': 'application/xml' } });
    });

    const client = createArxivClient(fetcher);
    await client.search(['test query'], signal, opts);

    const u = new URL(captured[0]);
    expect(u.protocol).toBe('https:');
    expect(u.host).toBe('export.arxiv.org');
  });

  it('parses a realistic Atom feed', async () => {
    const fetcher = vi.fn(async () => {
      return new Response(sampleXml, { status: 200, headers: { 'content-type': 'application/xml' } });
    });

    const client = createArxivClient(fetcher);
    const results = await client.search(['test'], signal, opts);

    expect(results).toHaveLength(2);
    expect(results[0].id).toBe('2401.12345v1');
    expect(results[0].title).toBe('Transformer Attention Mechanism for Natural Language Processing');
    expect(results[0].authors).toEqual(['Author One', 'Author Two', 'Author Three']);
    expect(results[0].categories).toEqual(['cs.CL', 'cs.LG']);
    expect(results[0].source).toBe('arxiv');
    expect(results[0].publishedDate).toBe('2024-01-15T00:00:00Z');
  });

  it('returns empty array for a feed with no entries', async () => {
    const fetcher = vi.fn(async () => {
      return new Response(emptyXml, { status: 200, headers: { 'content-type': 'application/xml' } });
    });

    const client = createArxivClient(fetcher);
    const results = await client.search(['test'], signal, opts);

    expect(results).toEqual([]);
  });

  it('honours a mirror base URL', async () => {
    const captured: string[] = [];
    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      captured.push(input instanceof URL ? input.toString() : String(input));
      return new Response(sampleXml, { status: 200, headers: { 'content-type': 'application/xml' } });
    });

    const client = createArxivClient(fetcher, 'https://mirror.example/api');
    await client.search(['test'], signal, opts);

    expect(captured[0]).toContain('https://mirror.example/api');
  });
});