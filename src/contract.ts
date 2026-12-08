export interface AcademicSourceConfig {
  id: string;
  name: string;
  enabled: boolean;
  apiBaseUrl: string;
  searchEndpoint: string;
  maxResults: number;
  defaultLanguage?: string;
}

export interface SearchResult {
  id: string;
  title: string;
  authors: string[];
  abstract: string;
  url: string;
  publishedDate?: string;
  source: string;
  doi?: string;
  categories?: string[];
}

export interface SourceDocument {
  title: string;
  content: string;
  url: string;
  source: string;
  metadata: Record<string, unknown>;
}

export interface AttachInput {
  text: string;
  min?: number;
  max?: number;
  perSearch?: number;
  split?: boolean;
  sources?: string[];
  mirrors?: Record<string, string>;
  timeout?: number;
  progressToken?: string;
}

export interface AttachOutput {
  paths: string[];
  progress?: { ok: string[]; failed: string[] };
}

export interface PlannerPrompt {
  systemPrompt: string;
  minQueries: number;
  maxQueries: number;
}

export const DEFAULT_SOURCES: AcademicSourceConfig[] = [
  {
    id: 'wikipedia',
    name: 'Wikipedia',
    enabled: true,
    apiBaseUrl: 'https://en.wikipedia.org/w/api.php',
    searchEndpoint: 'search',
    maxResults: 5,
    defaultLanguage: 'en',
  },
  {
    id: 'arxiv',
    name: 'arXiv',
    enabled: false,
    apiBaseUrl: 'https://export.arxiv.org/api/query',
    searchEndpoint: 'search',
    maxResults: 5,
    defaultLanguage: 'en',
  },
  {
    id: 'pubmed',
    name: 'PubMed',
    enabled: false,
    apiBaseUrl: 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils',
    searchEndpoint: 'esearch',
    maxResults: 5,
    defaultLanguage: 'en',
  },
  {
    id: 'doaj',
    name: 'DOAJ (Directory of Open Access Journals)',
    enabled: false,
    apiBaseUrl: 'https://doaj.org/api/v2',
    searchEndpoint: 'search/articles',
    maxResults: 5,
    defaultLanguage: 'en',
  },
  {
    id: 'semantic-scholar',
    name: 'Semantic Scholar',
    enabled: false,
    apiBaseUrl: 'https://api.semanticscholar.org/graph/v1',
    searchEndpoint: 'paper/search',
    maxResults: 5,
    defaultLanguage: 'en',
  },
  {
    id: 'openalex',
    name: 'OpenAlex',
    enabled: false,
    apiBaseUrl: 'https://api.openalex.org/works',
    searchEndpoint: 'search',
    maxResults: 5,
    defaultLanguage: 'en',
  },
];