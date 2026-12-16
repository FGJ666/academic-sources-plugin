import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  createWikipediaClient,
  createArxivClient,
  createPubMedClient,
  createSemanticScholarClient,
  createDOAJClient,
  createSourceClient,
  type SearchResult,
  type SearchOptions,
} from "../src/backend.js";

describe("Source Clients", () => {
  const mockSignal = new AbortController().signal;
  const defaultOptions: SearchOptions = { split: true, perSearch: 1, maxResults: 5 };

  function createMockFetcher(responses: Map<string, Response>) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof URL ? input.toString() : String(input);
      for (const [pattern, response] of responses) {
        if (url.includes(pattern)) {
          // Return a fresh response with the same data to avoid stream cloning issues
          const body = await response.clone().text();
          return new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        }
      }
      throw new Error(`No mock response for URL: ${url}`);
    });
  }

  function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }

  function textResponse(text: string, status = 200, headers: Record<string, string> = {}) {
    return new Response(text, {
      status,
      headers: { "content-type": "text/plain", ...headers },
    });
  }

  function xmlResponse(xml: string, status = 200) {
    return new Response(xml, {
      status,
      headers: { "content-type": "application/xml" },
    });
  }

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe("Wikipedia Client", () => {
    it("should search and return articles with extracts", async () => {
      const searchResponse = jsonResponse({
        query: {
          pages: [
            { pageid: 123, ns: 0, title: "Machine Learning", index: 1, pageprops: {} },
            { pageid: 456, ns: 0, title: "Neural Network", index: 2, pageprops: {} },
          ],
        },
      });

      const extractResponse = jsonResponse({
        query: {
          pages: [
            {
              pageid: 123,
              ns: 0,
              title: "Machine Learning",
              extract: "Machine learning is a field of study...",
              pageprops: {},
            },
          ],
        },
      });

      const fetcher = createMockFetcher(
        new Map([
          ["generator=search", searchResponse],
          ["pageids=123", extractResponse],
        ])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      const results = await client.search(["machine learning"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].title).toBe("Machine Learning");
      expect(results[0].source).toBe("wikipedia");
      expect(results[0].authors).toEqual(["Wikipedia contributors"]);
      expect(results[0].abstract).toContain("Machine learning is a field of study");
      expect(results[0].url).toBe("https://en.wikipedia.org/?curid=123");
    });

    it("should filter out disambiguation pages", async () => {
      const searchResponse = jsonResponse({
        query: {
          pages: [
            { pageid: 123, ns: 0, title: "Python (programming language)", index: 1, pageprops: {} },
            { pageid: 456, ns: 0, title: "Python", index: 2, pageprops: { disambiguation: true } },
          ],
        },
      });

      const extractResponse = jsonResponse({
        query: {
          pages: [
            {
              pageid: 123,
              ns: 0,
              title: "Python (programming language)",
              extract: "Python is a programming language...",
              pageprops: {},
            },
          ],
        },
      });

      const fetcher = createMockFetcher(
        new Map([
          ["generator=search", searchResponse],
          ["pageids=123", extractResponse],
        ])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      const results = await client.search(["python"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].title).toBe("Python (programming language)");
    });

    it("should skip pages with missing or empty extracts", async () => {
      const searchResponse = jsonResponse({
        query: {
          pages: [
            { pageid: 123, ns: 0, title: "Valid Page", index: 1, pageprops: {} },
            { pageid: 456, ns: 0, title: "Empty Extract", index: 2, pageprops: {} },
          ],
        },
      });

      const extractResponse1 = jsonResponse({
        query: {
          pages: [
            {
              pageid: 123,
              ns: 0,
              title: "Valid Page",
              extract: "Valid content here.",
              pageprops: {},
            },
          ],
        },
      });

      const extractResponse2 = jsonResponse({
        query: {
          pages: [
            {
              pageid: 456,
              ns: 0,
              title: "Empty Extract",
              extract: "",
              pageprops: {},
            },
          ],
        },
      });

      const fetcher = createMockFetcher(
        new Map([
          ["generator=search", searchResponse],
          ["pageids=123", extractResponse1],
          ["pageids=456", extractResponse2],
        ])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, perSearch: 2 });

      expect(results.length).toBe(1);
      expect(results[0].title).toBe("Valid Page");
    });

    it("should handle HTTP errors", async () => {
      const fetcher = createMockFetcher(
        new Map([["generator=search", jsonResponse({ error: { code: "internal" } }, 500)]])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Wikipedia returned HTTP 500"
      );
    });

    it("should handle throttling (429)", async () => {
      const fetcher = createMockFetcher(
        new Map([["generator=search", jsonResponse({ error: { code: "throttled" } }, 429, { "Retry-After": "5" })]])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Wikipedia is throttling requests"
      );
    });

    it("should handle rate limit error in response body", async () => {
      const fetcher = createMockFetcher(
        new Map([["generator=search", jsonResponse({ error: { code: "ratelimited" } })]])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Wikipedia is throttling requests"
      );
    });

    it("should handle maxlag error in response body", async () => {
      const fetcher = createMockFetcher(
        new Map([["generator=search", jsonResponse({ error: { code: "maxlag" } })]])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Wikipedia is throttling requests"
      );
    });

    it("should respect perSearch limit", async () => {
      const searchResponse = jsonResponse({
        query: {
          pages: [
            { pageid: 1, ns: 0, title: "Article 1", index: 1, pageprops: {} },
            { pageid: 2, ns: 0, title: "Article 2", index: 2, pageprops: {} },
            { pageid: 3, ns: 0, title: "Article 3", index: 3, pageprops: {} },
          ],
        },
      });

      const extractResponses = new Map([
        ["pageids=1", jsonResponse({ query: { pages: [{ pageid: 1, ns: 0, title: "Article 1", extract: "Content 1", pageprops: {} }] } })],
        ["pageids=2", jsonResponse({ query: { pages: [{ pageid: 2, ns: 0, title: "Article 2", extract: "Content 2", pageprops: {} }] } })],
        ["pageids=3", jsonResponse({ query: { pages: [{ pageid: 3, ns: 0, title: "Article 3", extract: "Content 3", pageprops: {} }] } })],
      ]);

      const fetcher = createMockFetcher(new Map([["generator=search", searchResponse], ...extractResponses]));

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, perSearch: 2 });

      expect(results.length).toBe(2);
    });

    it("should deduplicate by pageid across queries", async () => {
      const searchResponse = jsonResponse({
        query: {
          pages: [{ pageid: 123, ns: 0, title: "Same Article", index: 1, pageprops: {} }],
        },
      });

      const extractResponse = jsonResponse({
        query: {
          pages: [{ pageid: 123, ns: 0, title: "Same Article", extract: "Content", pageprops: {} }],
        },
      });

      const fetcher = createMockFetcher(
        new Map([
          ["generator=search", searchResponse],
          ["pageids=123", extractResponse],
        ])
      );

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      const results = await client.search(["query1", "query2"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
    });

    it("should handle timeout", async () => {
      const fetcher = vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"));

      const client = createWikipediaClient(fetcher, "TestAgent/1.0");
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });
  });

  describe("arXiv Client", () => {
    it("should parse XML response and extract article data", async () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2401.12345v1</id>
    <title>Attention Is All You Need</title>
    <summary>We propose a new neural network architecture...</summary>
    <published>2024-01-15T00:00:00Z</published>
    <author><name>Ashish Vaswani</name></author>
    <author><name>Noam Shazeer</name></author>
    <category term="cs.CL"/>
    <category term="cs.LG"/>
  </entry>
</feed>`;

      const fetcher = createMockFetcher(new Map([["export.arxiv.org", xmlResponse(xml)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["transformer"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].id).toBe("2401.12345v1");
      expect(results[0].title).toBe("Attention Is All You Need");
      expect(results[0].abstract).toBe("We propose a new neural network architecture...");
      expect(results[0].authors).toEqual(["Ashish Vaswani", "Noam Shazeer"]);
      expect(results[0].categories).toEqual(["cs.CL", "cs.LG"]);
      expect(results[0].source).toBe("arxiv");
      expect(results[0].url).toBe("http://arxiv.org/abs/2401.12345v1");
      expect(results[0].publishedDate).toBe("2024-01-15T00:00:00Z");
    });

    it("should handle multiple entries", async () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2401.11111v1</id>
    <title>Paper One</title>
    <summary>Abstract one</summary>
    <published>2024-01-01T00:00:00Z</published>
    <author><name>Author One</name></author>
    <category term="cs.AI"/>
  </entry>
  <entry>
    <id>http://arxiv.org/abs/2401.22222v1</id>
    <title>Paper Two</title>
    <summary>Abstract two</summary>
    <published>2024-01-02T00:00:00Z</published>
    <author><name>Author Two</name></author>
    <category term="cs.LG"/>
  </entry>
</feed>`;

      const fetcher = createMockFetcher(new Map([["export.arxiv.org", xmlResponse(xml)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, maxResults: 5 });

      expect(results.length).toBe(2);
      expect(results[0].title).toBe("Paper One");
      expect(results[1].title).toBe("Paper Two");
    });

    it("should handle missing optional fields", async () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <id>http://arxiv.org/abs/2401.12345v1</id>
    <title>Minimal Paper</title>
    <summary>Just an abstract</summary>
  </entry>
</feed>`;

      const fetcher = createMockFetcher(new Map([["export.arxiv.org", xmlResponse(xml)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].authors).toEqual([]);
      expect(results[0].categories).toEqual([]);
      expect(results[0].publishedDate).toBeUndefined();
    });

    it("should handle HTTP errors", async () => {
      const fetcher = createMockFetcher(new Map([["export.arxiv.org", textResponse("Server Error", 500)]]));

      const client = createArxivClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow("arXiv returned HTTP 500");
    });

    it("should handle malformed XML", async () => {
      const fetcher = createMockFetcher(new Map([["export.arxiv.org", textResponse("not xml", 200)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle empty feed", async () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom"></feed>`;

      const fetcher = createMockFetcher(new Map([["export.arxiv.org", xmlResponse(xml)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should respect maxResults limit", async () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry><id>http://arxiv.org/abs/2401.11111v1</id><title>Paper 1</title><summary>A1</summary></entry>
  <entry><id>http://arxiv.org/abs/2401.22222v1</id><title>Paper 2</title><summary>A2</summary></entry>
  <entry><id>http://arxiv.org/abs/2401.33333v1</id><title>Paper 3</title><summary>A3</summary></entry>
</feed>`;

      const fetcher = createMockFetcher(new Map([["export.arxiv.org", xmlResponse(xml)]]));

      const client = createArxivClient(fetcher);
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, maxResults: 2 });

      expect(results.length).toBe(2);
    });

    it("should handle timeout", async () => {
      const fetcher = vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"));

      const client = createArxivClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });
  });

  describe("PubMed Client", () => {
    it("parses live efetch payloads: attributed PMID, labelled multi-part abstract, inline tags, entities", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["38839268"] } });
      // Shape captured from the real efcgi rettype=abstract output (2026-12):
      // <PMID Version="1">…</PMID>, AbstractText sections with Label/NLMCategory
      // attributes, numeric entities, inline markup inside ArticleTitle.
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <MedlineCitation Status="MEDLINE" Owner="NLM">
      <PMID Version="1">38839268</PMID>
      <Article>
        <ArticleTitle>Aspirin for <i>primary</i> prevention &amp; cardiovascular death.</ArticleTitle>
        <Abstract>
          <AbstractText Label="BACKGROUND" NLMCategory="ESSENTIALL">During the past 30&#x2005;years, several trials&#x2019; results varied.</AbstractText>
          <AbstractText Label="METHODS">Randomised comparison of aspirin vs placebo.</AbstractText>
        </Abstract>
        <AuthorList CompleteYN="Y">
          <Author ValidYN="Y"><LastName>Smith</LastName><ForeName>John</ForeName></Author>
        </AuthorList>
        <PubDate><Year>2024</Year></PubDate>
      </Article>
    </MedlineCitation>
    <PubmedData>
      <ArticleIdList><ArticleId IdType="doi">10.1001/live.1</ArticleId></ArticleIdList>
    </PubmedData>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["aspirin"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].id).toBe("38839268");
      expect(results[0].url).toBe("https://pubmed.ncbi.nlm.nih.gov/38839268/");
      expect(results[0].title).toBe("Aspirin for primary prevention & cardiovascular death.");
      // every AbstractText section contributes, labelled ones get their label as prefix
      expect(results[0].abstract).toContain("BACKGROUND: During the past 30 years, several trials\u2019 results varied.");
      expect(results[0].abstract).toContain("METHODS: Randomised comparison of aspirin vs placebo.");
      expect(results[0].doi).toBe("10.1001/live.1");
      expect(results[0].authors).toEqual(["John Smith"]);
    });

    it("should perform two-step search (esearch + efetch)", async () => {
      const searchResponse = jsonResponse({
        esearchresult: { idlist: ["12345678", "87654321"] },
      });

      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <PMID>12345678</PMID>
    <ArticleTitle>Test Article</ArticleTitle>
    <Abstract><AbstractText>This is the abstract.</AbstractText></Abstract>
    <PubDate><Year>2024</Year></PubDate>
    <AuthorList>
      <Author><LastName>Smith</LastName><ForeName>John</ForeName></Author>
      <Author><LastName>Doe</LastName><ForeName>Jane</ForeName></Author>
    </AuthorList>
    <ArticleIdList><ArticleId IdType="doi">10.1234/test.doi</ArticleId></ArticleIdList>
  </PubmedArticle>
  <PubmedArticle>
    <PMID>87654321</PMID>
    <ArticleTitle>Second Article</ArticleTitle>
    <Abstract><AbstractText>Another abstract.</AbstractText></Abstract>
    <PubDate><Year>2023</Year></PubDate>
    <AuthorList>
      <Author><LastName>Brown</LastName><ForeName>Alice</ForeName></Author>
    </AuthorList>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["covid"], mockSignal, defaultOptions);

      expect(results.length).toBe(2);
      expect(results[0].id).toBe("12345678");
      expect(results[0].title).toBe("Test Article");
      expect(results[0].abstract).toBe("This is the abstract.");
      expect(results[0].authors).toEqual(["John Smith", "Jane Doe"]);
      expect(results[0].publishedDate).toBe("2024");
      expect(results[0].doi).toBe("10.1234/test.doi");
      expect(results[0].source).toBe("pubmed");
      expect(results[0].url).toBe("https://pubmed.ncbi.nlm.nih.gov/12345678/");
    });

    it("should format author names as 'FirstName LastName'", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["11111111"] } });
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <PMID>11111111</PMID>
    <ArticleTitle>Author Format Test</ArticleTitle>
    <Abstract><AbstractText>Test</AbstractText></Abstract>
    <AuthorList>
      <Author><LastName>Von Neumann</LastName><ForeName>John</ForeName></Author>
      <Author><LastName>Smith-Johnson</LastName><ForeName>Mary Ann</ForeName></Author>
    </AuthorList>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results[0].authors).toEqual(["John Von Neumann", "Mary Ann Smith-Johnson"]);
    });

    it("should extract DOI from ArticleIdList", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["99999999"] } });
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <PMID>99999999</PMID>
    <ArticleTitle>DOI Test</ArticleTitle>
    <Abstract><AbstractText>Test</AbstractText></Abstract>
    <ArticleIdList>
      <ArticleId IdType="pubmed">99999999</ArticleId>
      <ArticleId IdType="doi">10.1000/xyz123</ArticleId>
      <ArticleId IdType="pmc">PMC123456</ArticleId>
    </ArticleIdList>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results[0].doi).toBe("10.1000/xyz123");
    });

    it("should handle empty search results", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: [] } });

      const fetcher = createMockFetcher(new Map([["esearch.fcgi", searchResponse]]));

      const client = createPubMedClient(fetcher);
      const results = await client.search(["nonexistent"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle missing abstract", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["11111111"] } });
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <PMID>11111111</PMID>
    <ArticleTitle>No Abstract</ArticleTitle>
    <PubDate><Year>2024</Year></PubDate>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0); // Article skipped due to missing abstract
    });

    it("should handle missing PMID", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["11111111"] } });
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <ArticleTitle>No PMID</ArticleTitle>
    <Abstract><AbstractText>Test</AbstractText></Abstract>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle HTTP error on esearch", async () => {
      const fetcher = createMockFetcher(new Map([["esearch.fcgi", textResponse("Error", 500)]]));

      const client = createPubMedClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow("PubMed search returned HTTP 500");
    });

    it("should handle HTTP error on efetch", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["11111111"] } });

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", textResponse("Error", 500)],
        ])
      );

      const client = createPubMedClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow("PubMed fetch returned HTTP 500");
    });

    it("should limit authors to 10", async () => {
      const searchResponse = jsonResponse({ esearchresult: { idlist: ["11111111"] } });
      const authors = Array.from({ length: 15 }, (_, i) => `<Author><LastName>Author${i}</LastName><ForeName>First${i}</ForeName></Author>`).join("");
      const fetchXml = `<?xml version="1.0"?>
<PubmedArticleSet>
  <PubmedArticle>
    <PMID>11111111</PMID>
    <ArticleTitle>Many Authors</ArticleTitle>
    <Abstract><AbstractText>Test</AbstractText></Abstract>
    <AuthorList>${authors}</AuthorList>
  </PubmedArticle>
</PubmedArticleSet>`;

      const fetcher = createMockFetcher(
        new Map([
          ["esearch.fcgi", searchResponse],
          ["efetch.fcgi", xmlResponse(fetchXml)],
        ])
      );

      const client = createPubMedClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results[0].authors.length).toBe(10);
    });

    it("should handle timeout", async () => {
      const fetcher = vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"));

      const client = createPubMedClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });
  });

  describe("Semantic Scholar Client", () => {
    it("should parse JSON response and extract paper data", async () => {
      const response = jsonResponse({
        data: [
          {
            paperId: "abc123",
            title: "Deep Learning Paper",
            abstract: "This paper presents...",
            authors: [{ name: "Author One" }, { name: "Author Two" }],
            year: 2024,
            url: "https://semanticscholar.org/paper/abc123",
            venue: "NeurIPS",
            citationCount: 100,
            fieldsOfStudy: ["Computer Science", "Machine Learning"],
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", response]]));

      const client = createSemanticScholarClient(fetcher);
      const results = await client.search(["deep learning"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].id).toBe("abc123");
      expect(results[0].title).toBe("Deep Learning Paper");
      expect(results[0].abstract).toBe("This paper presents...");
      expect(results[0].authors).toEqual(["Author One", "Author Two"]);
      expect(results[0].publishedDate).toBe("2024");
      expect(results[0].url).toBe("https://semanticscholar.org/paper/abc123");
      expect(results[0].source).toBe("semantic-scholar");
      expect(results[0].categories).toEqual(["Computer Science", "Machine Learning"]);
    });

    it("should handle missing optional fields", async () => {
      const response = jsonResponse({
        data: [
          {
            paperId: "minimal123",
            title: "Minimal Paper",
            authors: [],
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", response]]));

      const client = createSemanticScholarClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].abstract).toBe("");
      expect(results[0].authors).toEqual([]);
      expect(results[0].publishedDate).toBeUndefined();
      expect(results[0].categories).toEqual([]);
      expect(results[0].url).toBe("https://www.semanticscholar.org/paper/minimal123");
    });

    it("should handle rate limit (429)", async () => {
      const fetcher = createMockFetcher(
        new Map([["api.semanticscholar.org", textResponse("Rate Limited", 429)]])
      );

      const client = createSemanticScholarClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Semantic Scholar rate limit exceeded"
      );
    });

    it("should handle other HTTP errors", async () => {
      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", textResponse("Server Error", 500)]]));

      const client = createSemanticScholarClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(
        "Semantic Scholar returned HTTP 500"
      );
    });

    it("should handle empty data array", async () => {
      const response = jsonResponse({ data: [] });

      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", response]]));

      const client = createSemanticScholarClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle missing data field", async () => {
      const response = jsonResponse({});

      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", response]]));

      const client = createSemanticScholarClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should respect maxResults limit", async () => {
      const response = jsonResponse({
        data: [
          { paperId: "1", title: "Paper 1", authors: [] },
          { paperId: "2", title: "Paper 2", authors: [] },
          { paperId: "3", title: "Paper 3", authors: [] },
        ],
      });

      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", response]]));

      const client = createSemanticScholarClient(fetcher);
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, maxResults: 2 });

      expect(results.length).toBe(2);
    });

    it("should handle malformed JSON", async () => {
      const fetcher = createMockFetcher(new Map([["api.semanticscholar.org", textResponse("not json", 200)]]));

      const client = createSemanticScholarClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });

    it("should handle timeout", async () => {
      const fetcher = vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"));

      const client = createSemanticScholarClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });
  });

  describe("DOAJ Client", () => {
    it("should parse article data and extract keywords as categories", async () => {
      const response = jsonResponse({
        results: [
          {
            id: "doaj123",
            bibjson: {
              title: "Open Access Article",
              author: [{ name: "Author One" }, { name: "Author Two" }],
              abstract: "This is an open access article...",
              year: "2024",
              link: [{ url: "https://example.com/article" }],
              identifier: [{ type: "doi", id: "10.1234/doaj.123" }],
              keywords: ["machine learning", "open access", "research"],
            },
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["open access"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].id).toBe("doaj123");
      expect(results[0].title).toBe("Open Access Article");
      expect(results[0].authors).toEqual(["Author One", "Author Two"]);
      expect(results[0].abstract).toBe("This is an open access article...");
      expect(results[0].publishedDate).toBe("2024");
      expect(results[0].doi).toBe("10.1234/doaj.123");
      expect(results[0].categories).toEqual(["machine learning", "open access", "research"]);
      expect(results[0].source).toBe("doaj");
      expect(results[0].url).toBe("https://example.com/article");
    });

    it("should handle missing optional fields", async () => {
      const response = jsonResponse({
        results: [
          {
            id: "minimal456",
            bibjson: {
              title: "Minimal Article",
            },
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].title).toBe("Minimal Article");
      expect(results[0].authors).toEqual([]);
      expect(results[0].abstract).toBe("");
      expect(results[0].publishedDate).toBeUndefined();
      expect(results[0].doi).toBeUndefined();
      expect(results[0].categories).toEqual([]);
      expect(results[0].url).toContain("doaj.org/article/minimal456");
    });

    it("should generate fallback ID when missing", async () => {
      const response = jsonResponse({
        results: [
          {
            bibjson: { title: "No ID Article" },
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(1);
      expect(results[0].id).toBeTruthy();
    });

    it("should extract DOI from identifiers", async () => {
      const response = jsonResponse({
        results: [
          {
            id: "test789",
            bibjson: {
              title: "DOI Test",
              identifier: [
                { type: "issn", id: "1234-5678" },
                { type: "doi", id: "10.5555/test.doi" },
                { type: "other", id: "xyz" },
              ],
            },
          },
        ],
      });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results[0].doi).toBe("10.5555/test.doi");
    });

    it("should handle HTTP errors", async () => {
      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", textResponse("Not Found", 404)]]));

      const client = createDOAJClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow("DOAJ returned HTTP 404");
    });

    it("should handle empty results", async () => {
      const response = jsonResponse({ results: [] });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle missing results field", async () => {
      const response = jsonResponse({});

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, defaultOptions);

      expect(results.length).toBe(0);
    });

    it("should handle malformed JSON", async () => {
      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", textResponse("not json", 200)]]));

      const client = createDOAJClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });

    it("should respect maxResults limit", async () => {
      const response = jsonResponse({
        results: [
          { id: "1", bibjson: { title: "Article 1" } },
          { id: "2", bibjson: { title: "Article 2" } },
          { id: "3", bibjson: { title: "Article 3" } },
        ],
      });

      const fetcher = createMockFetcher(new Map([["doaj.org/api/v2", response]]));

      const client = createDOAJClient(fetcher);
      const results = await client.search(["test"], mockSignal, { ...defaultOptions, maxResults: 2 });

      expect(results.length).toBe(2);
    });

    it("should handle timeout", async () => {
      const fetcher = vi.fn().mockRejectedValue(new DOMException("Timeout", "TimeoutError"));

      const client = createDOAJClient(fetcher);
      await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
    });
  });

  describe("createSourceClient factory", () => {
    it("should create Wikipedia client", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("wikipedia", fetcher, "TestAgent/1.0");
      expect(client).not.toBeNull();
      expect(client?.getSourceId()).toBe("wikipedia");
    });

    it("should create arXiv client", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("arxiv", fetcher, "TestAgent/1.0");
      expect(client).not.toBeNull();
      expect(client?.getSourceId()).toBe("arxiv");
    });

    it("should create PubMed client", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("pubmed", fetcher, "TestAgent/1.0");
      expect(client).not.toBeNull();
      expect(client?.getSourceId()).toBe("pubmed");
    });

    it("should create Semantic Scholar client", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("semantic-scholar", fetcher, "TestAgent/1.0");
      expect(client).not.toBeNull();
      expect(client?.getSourceId()).toBe("semantic-scholar");
    });

    it("should create DOAJ client", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("doaj", fetcher, "TestAgent/1.0");
      expect(client).not.toBeNull();
      expect(client?.getSourceId()).toBe("doaj");
    });

    it("should return null for unknown source", () => {
      const fetcher = vi.fn();
      const client = createSourceClient("unknown", fetcher, "TestAgent/1.0");
      expect(client).toBeNull();
    });
  });

  describe("Cross-client error handling", () => {
    it("should handle network errors consistently", async () => {
      const networkError = new TypeError("Network request failed");

      const clients = [
        createWikipediaClient(vi.fn().mockRejectedValue(networkError), "TestAgent/1.0"),
        createArxivClient(vi.fn().mockRejectedValue(networkError)),
        createPubMedClient(vi.fn().mockRejectedValue(networkError)),
        createSemanticScholarClient(vi.fn().mockRejectedValue(networkError)),
        createDOAJClient(vi.fn().mockRejectedValue(networkError)),
      ];

      for (const client of clients) {
        await expect(client.search(["test"], mockSignal, defaultOptions)).rejects.toThrow();
      }
    });

    it("should handle abort signal", async () => {
      const abortSignal = AbortSignal.abort();

      const clients = [
        createWikipediaClient(vi.fn(), "TestAgent/1.0"),
        createArxivClient(vi.fn()),
        createPubMedClient(vi.fn()),
        createSemanticScholarClient(vi.fn()),
        createDOAJClient(vi.fn()),
      ];

      for (const client of clients) {
        await expect(client.search(["test"], abortSignal, defaultOptions)).rejects.toThrow();
      }
    });
  });
});

describe("OpenAlex Client", () => {
  const mockSignal = new AbortController().signal;
  const defaultOptions: SearchOptions = { split: true, perSearch: 1, maxResults: 5 };

  function createMockFetcher(responses: Map<string, Response>) {
    return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = input instanceof URL ? input.toString() : String(input);
      for (const [pattern, response] of responses) {
        if (url.includes(pattern)) {
          const body = await response.clone().text();
          return new Response(body, {
            status: response.status,
            statusText: response.statusText,
            headers: response.headers,
          });
        }
      }
      throw new Error(`No mock response for URL: ${url}`);
    });
  }

  function jsonResponse(data: unknown, status = 200, headers: Record<string, string> = {}) {
    return new Response(JSON.stringify(data), {
      status,
      headers: { "content-type": "application/json", ...headers },
    });
  }

  it("should register via createSourceClient factory", () => {
    const fetcher = vi.fn();
    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();
    expect(client!.getSourceId()).toBe("openalex");
  });

  it("should map and filter OpenAlex works correctly", async () => {
    const validWork = {
      id: "https://openalex.org/W123",
      doi: "https://doi.org/10.1038/s41586-023-00001-2",
      title: "Attention Is All You Need",
      publication_year: 2017,
      is_oa: true,
      open_access: { is_oa: true, oa_url: "https://arxiv.org/pdf/1706.03762" },
      primary_location: { landing_page_url: "https://arxiv.org/abs/1706.03762", pdf_url: "https://arxiv.org/pdf/1706.03762" },
      authorships: [{ author: { display_name: "Ashish Vaswani" } }, { author: { display_name: "Noam Shazeer" } }],
      topics: [{ display_name: "Machine Learning" }, { display_name: "Artificial Intelligence" }],
      abstract_inverted_index: { Attention: [0], is: [1], all: [2], you: [3], need: [4] },
    };

    const nonOAWork = {
      ...validWork,
      id: "https://openalex.org/W456",
      doi: "https://doi.org/10.1038/s41586-023-00002-3",
      is_oa: false,
      open_access: { is_oa: false, oa_url: null },
    };

    const noPdfWork = {
      ...validWork,
      id: "https://openalex.org/W789",
      doi: "https://doi.org/10.1038/s41586-023-00003-4",
      is_oa: true,
      open_access: { is_oa: true, oa_url: null },
      primary_location: { landing_page_url: "https://example.org/x", pdf_url: null },
    };

    const response = jsonResponse({
      meta: {},
      results: [validWork, nonOAWork, noPdfWork],
    });

    const fetcher = createMockFetcher(new Map([["api.openalex.org", response]]));
    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    const results = await client!.search(["machine learning"], mockSignal, defaultOptions);

    expect(results.length).toBe(1);
    expect(results[0]).toEqual({
      id: "W123",
      title: "Attention Is All You Need",
      authors: ["Ashish Vaswani", "Noam Shazeer"],
      doi: "10.1038/s41586-023-00001-2",
      url: "https://doi.org/10.1038/s41586-023-00001-2",
      source: "openalex",
      publishedDate: "2017",
      abstract: "Attention is all you need",
      categories: ["Machine Learning", "Artificial Intelligence"],
    });
  });

  it("should construct request with correct query parameters", async () => {
    const validWork = {
      id: "https://openalex.org/W123",
      doi: "https://doi.org/10.1038/s41586-023-00001-2",
      title: "Test Paper",
      publication_year: 2023,
      is_oa: true,
      open_access: { is_oa: true, oa_url: "https://example.org/pdf" },
      primary_location: { landing_page_url: "https://example.org/abs", pdf_url: "https://example.org/pdf" },
      authorships: [{ author: { display_name: "Test Author" } }],
      topics: [{ display_name: "Computer Science" }],
      abstract_inverted_index: { Test: [0], paper: [1] },
    };

    const response = jsonResponse({ meta: {}, results: [validWork] });
    let capturedUrl: string | null = null;

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      capturedUrl = input instanceof URL ? input.toString() : String(input);
      return response;
    });

    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    await client!.search(["machine learning"], mockSignal, defaultOptions);

    expect(capturedUrl).not.toBeNull();
    const url = new URL(capturedUrl!);
    expect(url.searchParams.get("search")).toBe("machine learning");
    expect(url.searchParams.get("filter")).toContain("is_oa:true");
    expect(url.searchParams.get("select")).toContain("abstract_inverted_index");
    expect(url.searchParams.get("per-page")).toBeDefined();
  });

  it("should respect maxResults cap across multiple queries", async () => {
    const work1 = {
      id: "https://openalex.org/W1",
      doi: "https://doi.org/10.1000/1",
      title: "Paper 1",
      publication_year: 2023,
      is_oa: true,
      open_access: { is_oa: true, oa_url: "https://example.org/pdf1" },
      primary_location: { landing_page_url: "https://example.org/abs1", pdf_url: "https://example.org/pdf1" },
      authorships: [{ author: { display_name: "Author 1" } }],
      topics: [{ display_name: "CS" }],
      abstract_inverted_index: { Paper: [0], one: [1] },
    };

    const work2 = {
      ...work1,
      id: "https://openalex.org/W2",
      doi: "https://doi.org/10.1000/2",
      title: "Paper 2",
      abstract_inverted_index: { Paper: [0], two: [1] },
    };

    const response1 = jsonResponse({ meta: {}, results: [work1, work2] });
    const response2 = jsonResponse({ meta: {}, results: [work1, work2] });

    const fetcher = createMockFetcher(
      new Map([
        ["api.openalex.org/works?search=query1", response1],
        ["api.openalex.org/works?search=query2", response2],
      ])
    );

    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    const results = await client!.search(["query1", "query2"], mockSignal, { ...defaultOptions, maxResults: 2 });

    expect(results.length).toBeLessThanOrEqual(2);
  });

  it("should return empty array for empty results", async () => {
    const response = jsonResponse({ results: [] });

    const fetcher = createMockFetcher(new Map([["api.openalex.org", response]]));
    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    const results = await client!.search(["nonexistent"], mockSignal, defaultOptions);

    expect(results).toEqual([]);
  });

  it("should throw on HTTP 500", async () => {
    const response = jsonResponse({ error: "Internal Server Error" }, 500);

    const fetcher = createMockFetcher(new Map([["api.openalex.org", response]]));
    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    await expect(client!.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(/OpenAlex returned HTTP 500/);
  });

  it("should throw on HTTP 429 rate limit", async () => {
    const response = jsonResponse({ error: "Rate limited" }, 429);

    const fetcher = createMockFetcher(new Map([["api.openalex.org", response]]));
    const client = createSourceClient("openalex", fetcher, "TestAgent/1.0");
    expect(client).not.toBeNull();

    await expect(client!.search(["test"], mockSignal, defaultOptions)).rejects.toThrow(/rate limit|429/i);
  });
});