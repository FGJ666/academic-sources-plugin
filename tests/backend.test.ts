import { describe, it, expect, vi, beforeEach } from "vitest";
import { 
  removeFileReferences, 
  parseQueries, 
  chapters, 
  sourceDocument,
  deduplicateArticles,
  DEFAULT_SOURCES,
  type SearchResult 
} from "../src/backend.js";

describe("removeFileReferences", () => {
  it("should remove backtick-quoted file paths", () => {
    const text = 'See `/path/to/file.txt` for details';
    const result = removeFileReferences(text);
    expect(result).not.toContain('/path/to/file.txt');
  });

  it("should keep non-file-path backticks", () => {
    const text = 'Use `npm install` to install';
    const result = removeFileReferences(text);
    expect(result).toContain('npm install');
  });

  it("should handle Windows paths", () => {
    const text = 'Check `C:\\Users\\file.txt`';
    const result = removeFileReferences(text);
    expect(result).not.toContain('C:\\Users\\file.txt');
  });

  it("should handle UNC paths", () => {
    const text = 'Access `\\\\server\\share\\file.txt`';
    const result = removeFileReferences(text);
    expect(result).not.toContain('\\\\server\\share\\file.txt');
  });

  it("should handle home directory paths", () => {
    const text = 'File at `~/documents/file.txt`';
    const result = removeFileReferences(text);
    expect(result).not.toContain('~/documents/file.txt');
  });
});

describe("parseQueries", () => {
  it("should parse valid JSON array", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '["machine learning", "neural networks"]' }]
    };
    const result = parseQueries(message, 1, 3);
    expect(result).toEqual(['machine learning', 'neural networks']);
  });

  it("should parse JSON with code fences", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '```json\n["topic1", "topic2"]\n```' }]
    };
    const result = parseQueries(message, 1, 3);
    expect(result).toEqual(['topic1', 'topic2']);
  });

  it("should throw on invalid JSON", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: 'not json' }]
    };
    expect(() => parseQueries(message, 1, 3)).toThrow('valid search plan');
  });

  it("should throw on too many queries", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '["a", "b", "c", "d"]' }]
    };
    expect(() => parseQueries(message, 1, 3)).toThrow('valid search plan');
  });

  it("should throw on non-array", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '"single string"' }]
    };
    expect(() => parseQueries(message, 1, 3)).toThrow('valid search plan');
  });

  it("should throw when queries less than minimum", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '["only one"]' }]
    };
    expect(() => parseQueries(message, 2, 3)).toThrow('2 distinct search topics');
  });

  it("should deduplicate case-insensitive", () => {
    const message = {
      stopReason: 'stop',
      content: [{ type: 'text', text: '["Machine Learning", "machine learning", "Neural Networks"]' }]
    };
    const result = parseQueries(message, 1, 5);
    expect(result.length).toBe(2);
  });

  it("should throw on non-stop reason", () => {
    const message = {
      stopReason: 'length',
      content: [{ type: 'text', text: '["topic"]' }]
    };
    expect(() => parseQueries(message, 1, 3)).toThrow('did not finish');
  });
});

describe("chapters", () => {
  it("should split by == headers", () => {
    const extract = `Introduction text
== Section 1 ==
Section 1 content
== Section 2 ==
Section 2 content`;
    const result = chapters(extract);
    expect(result.length).toBe(3);
    expect(result[0].title).toBe('Introduction');
    expect(result[1].title).toBe('Section 1');
    expect(result[2].title).toBe('Section 2');
  });

  it("should handle empty sections", () => {
    const extract = `Intro
== Empty ==
== Also Empty ==
End`;
    const result = chapters(extract);
    // "Empty" has no body content so it's skipped; "Also Empty" has "End" as body
    expect(result.length).toBe(2);
    expect(result[0].title).toBe('Introduction');
    expect(result[1].title).toBe('Also Empty');
  });

  it("should handle no headers", () => {
    const extract = 'Just plain text without headers';
    const result = chapters(extract);
    expect(result.length).toBe(1);
    expect(result[0].title).toBe('Introduction');
    expect(result[0].body).toBe(extract);
  });
});

describe("sourceDocument", () => {
  it("should format document with title and URL", () => {
    const page = {
      id: '123',
      title: 'Test Article',
      authors: ['Author One', 'Author Two'],
      abstract: 'Test abstract',
      url: 'https://example.com/123',
      source: 'arxiv',
      publishedDate: '2024-01-15',
      doi: '10.1234/test',
      categories: ['cs.AI', 'cs.LG'],
    };
    const doc = sourceDocument(page);
    expect(doc).toContain('# Test Article');
    expect(doc).toContain('Source: arxiv');
    expect(doc).toContain('Article: https://example.com/123');
    expect(doc).toContain('DOI: 10.1234/test');
    expect(doc).toContain('Published: 2024-01-15');
    expect(doc).toContain('Authors: Author One, Author Two');
    expect(doc).toContain('Test abstract');
  });

  it("should include chapter title when provided", () => {
    const page = {
      id: '123',
      title: 'Test Article',
      authors: [],
      abstract: 'Full text',
      url: 'https://example.com/123',
      source: 'wikipedia',
      categories: [],
    };
    const chapter = { title: 'Methods', body: 'Methods content' };
    const doc = sourceDocument(page, chapter);
    expect(doc).toContain('# Test Article — Methods');
    expect(doc).toContain('Methods content');
  });

  it("should handle missing optional fields", () => {
    const page = {
      id: '123',
      title: 'Minimal Article',
      authors: [],
      abstract: 'Abstract only',
      url: 'https://example.com/123',
      source: 'doaj',
      categories: [],
    };
    const doc = sourceDocument(page);
    expect(doc).toContain('# Minimal Article');
    expect(doc).not.toContain('DOI:');
    expect(doc).not.toContain('Published:');
    expect(doc).not.toContain('Authors:');
  });
});

describe("DEFAULT_SOURCES", () => {
  it("should have all expected sources", () => {
    const ids = DEFAULT_SOURCES.map(s => s.id);
    expect(ids).toContain('wikipedia');
    expect(ids).toContain('arxiv');
    expect(ids).toContain('pubmed');
    expect(ids).toContain('doaj');
    expect(ids).toContain('semantic-scholar');
  });

  it("should have unique IDs", () => {
    const ids = DEFAULT_SOURCES.map(s => s.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  it("should have required fields", () => {
    for (const source of DEFAULT_SOURCES) {
      expect(source.id).toBeTruthy();
      expect(source.name).toBeTruthy();
      expect(source.apiBaseUrl).toBeTruthy();
      expect(source.maxResults).toBeGreaterThan(0);
    }
  });
});

describe("deduplicateArticles", () => {
  const createArticle = (overrides: Partial<SearchResult> = {}): SearchResult => ({
    id: '1',
    title: 'Test Article',
    authors: ['Author One'],
    abstract: 'Test abstract',
    url: 'https://example.com/1',
    source: 'arxiv',
    ...overrides,
  });

  it("should keep unique articles", () => {
    const articles = [
      createArticle({ id: '1', title: 'Article A', authors: ['Author A'] }),
      createArticle({ id: '2', title: 'Article B', authors: ['Author B'] }),
    ];
    const result = deduplicateArticles(articles);
    expect(result.length).toBe(2);
  });

  it("should deduplicate by DOI", () => {
    const articles = [
      createArticle({ id: '1', title: 'Article A', doi: '10.1234/test' }),
      createArticle({ id: '2', title: 'Different Title', doi: '10.1234/test' }), // Same DOI
    ];
    const result = deduplicateArticles(articles);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe('1'); // Keeps first
  });

  it("should deduplicate by normalized title + first author", () => {
    const articles = [
      createArticle({ id: '1', title: 'Machine Learning', authors: ['John Smith'] }),
      createArticle({ id: '2', title: 'machine learning', authors: ['john smith'] }), // Same normalized
    ];
    const result = deduplicateArticles(articles);
    expect(result.length).toBe(1);
  });

  it("should prefer article with more metadata when deduplicating", () => {
    const articles = [
      createArticle({ id: '1', title: 'Article', authors: ['A'], abstract: 'short', categories: [] }),
      createArticle({ id: '2', title: 'article', authors: ['a'], abstract: 'much longer abstract with more content', categories: ['cs.AI', 'cs.LG'] }),
    ];
    const result = deduplicateArticles(articles);
    expect(result.length).toBe(1);
    expect(result[0].id).toBe('2'); // Keeps the one with more metadata
  });

  it("should handle articles without DOI", () => {
    const articles = [
      createArticle({ id: '1', title: 'No DOI Article', authors: ['Author'], doi: undefined }),
      createArticle({ id: '2', title: 'no doi article', authors: ['author'], doi: undefined }),
    ];
    const result = deduplicateArticles(articles);
    expect(result.length).toBe(1);
  });

  it("should handle empty array", () => {
    const result = deduplicateArticles([]);
    expect(result.length).toBe(0);
  });

  it("should handle single article", () => {
    const result = deduplicateArticles([createArticle()]);
    expect(result.length).toBe(1);
  });
});