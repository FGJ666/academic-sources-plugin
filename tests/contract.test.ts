import { describe, it, expect } from "vitest";
import { 
  DEFAULT_SOURCES, 
  type AcademicSourceConfig,
  type SearchResult,
  type AttachInput,
  type AttachOutput 
} from "../src/contract.js";

describe("Contract types", () => {
  describe("DEFAULT_SOURCES", () => {
    it("should have exactly 5 sources", () => {
      expect(DEFAULT_SOURCES.length).toBe(5);
    });

    it("should have correct source IDs", () => {
      const ids = DEFAULT_SOURCES.map(s => s.id).sort();
      expect(ids).toEqual(['arxiv', 'doaj', 'pubmed', 'semantic-scholar', 'wikipedia']);
    });

    it("each source should have required properties", () => {
      for (const source of DEFAULT_SOURCES) {
        expect(source).toHaveProperty('id');
        expect(source).toHaveProperty('name');
        expect(source).toHaveProperty('enabled');
        expect(source).toHaveProperty('apiBaseUrl');
        expect(source).toHaveProperty('searchEndpoint');
        expect(source).toHaveProperty('maxResults');
        expect(typeof source.enabled).toBe('boolean');
        expect(typeof source.maxResults).toBe('number');
      }
    });
  });

  describe("SearchResult type", () => {
    it("should accept valid search result", () => {
      const result: SearchResult = {
        id: '123',
        title: 'Test Paper',
        authors: ['Author A'],
        abstract: 'Abstract text',
        url: 'https://example.com/123',
        source: 'arxiv',
        publishedDate: '2024-01-01',
        doi: '10.1234/test',
        categories: ['cs.AI'],
      };
      expect(result.id).toBe('123');
    });

    it("should allow optional fields to be undefined", () => {
      const result: SearchResult = {
        id: '123',
        title: 'Test',
        authors: [],
        abstract: 'Abstract',
        url: 'https://example.com',
        source: 'wikipedia',
      };
      expect(result.publishedDate).toBeUndefined();
      expect(result.doi).toBeUndefined();
    });
  });

  describe("AttachInput type", () => {
    it("should accept minimal input", () => {
      const input: AttachInput = {
        text: 'Search for machine learning papers',
      };
      expect(input.text).toBe('Search for machine learning papers');
    });

    it("should accept full input with all options", () => {
      const input: AttachInput = {
        text: 'Search query',
        min: 2,
        max: 5,
        perSearch: 3,
        split: false,
        sources: ['arxiv', 'pubmed'],
      };
      expect(input.min).toBe(2);
      expect(input.sources).toEqual(['arxiv', 'pubmed']);
    });
  });

  describe("AttachOutput type", () => {
    it("should have paths array", () => {
      const output: AttachOutput = {
        paths: ['/path/to/file1.md', '/path/to/file2.md'],
      };
      expect(output.paths.length).toBe(2);
    });
  });
});