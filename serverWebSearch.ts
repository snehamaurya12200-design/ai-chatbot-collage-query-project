export type SearchSourceMode = 'auto' | 'college' | 'web' | 'ai';
export type SourceStrategy = 'ai' | 'college' | 'web' | 'combined';

export interface WebSearchResultItem {
  title: string;
  siteName: string;
  domain: string;
  url: string;
  snippet: string;
  publishedDate?: string;
  score: number;
}

export interface WebSourceCitation {
  title: string;
  siteName: string;
  domain: string;
  url?: string;
  publishedDate?: string;
  sourceType: 'college' | 'web' | 'ai';
}

export interface SearchPlan {
  strategy: SourceStrategy;
  needsWebSearch: boolean;
  searchQuery: string;
  reason: string;
}

const SEARCH_CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_CACHE_ENTRIES = 120;
const RATE_WINDOW_MS = 60 * 1000;
const MAX_SEARCHES_PER_MINUTE = 45;

const searchCache = new Map<
  string,
  { timestamp: number; provider: string; results: WebSearchResultItem[] }
>();
const recentSearchTimestamps: number[] = [];

const AUTHORITATIVE_DOMAINS = [
  'developer.mozilla.org',
  'php.net',
  'learn.microsoft.com',
  'docs.python.org',
  'python.org',
  'docs.oracle.com',
  'w3.org',
  'w3schools.com',
  'geeksforgeeks.org',
  'tutorialspoint.com',
  'javatpoint.com',
  'ibm.com',
  'aws.amazon.com',
  'cloud.google.com',
  'angular.io',
  'angularjs.org',
  'react.dev',
  'arxiv.org',
  'ieee.org',
  'acm.org',
  'wikipedia.org',
  'ugc.gov.in',
  'aicte-india.org',
  'education.gov.in',
];

const CURRENT_INFO_KEYWORDS = [
  'latest', '2025', '2026', '2027', 'current', 'currently', 'recent', 'recently',
  'new version', 'release', 'released', 'news', 'today', 'update', 'updated',
  'trend', 'trends', 'ugc', 'aicte', 'nep 2020', 'nep', 'benchmark', 'statistics',
  'ranking', 'cutoff', 'date', 'schedule', 'changes', 'modern',
];

const INTERNAL_COLLEGE_KEYWORDS = [
  'bonafide', 'leaving certificate', 'transfer certificate', 'tc', 'id card',
  'hall ticket', 'admit card', 'college fee', 'tuition fee', 'installment',
  'scholarship', 'freeship', 'office timing', 'counter no', 'attendance shortage',
  'condonation', 'detention', 't&p cell', 'placement cell', 'mid-semester',
  'end-semester', 'lab journal', 'term work', 'passing marks', 'revaluation',
];

const EDUCATIONAL_KEYWORDS = [
  'define', 'definition', 'explain', 'differentiate', 'difference', 'compare',
  'short note', 'advantages', 'disadvantages', 'limitations', 'features',
  'characteristics', 'architecture', 'working', 'diagram', 'flowchart', 'mvc',
  'php', 'javascript', 'html', 'css', 'xml', 'angularjs', 'asp.net', 'dbms',
  'sql', 'normalization', 'acid', 'artificial intelligence', 'data science',
  'machine learning', 'python', 'java', 'oops', 'software engineering', 'sdlc',
  'agile', 'algorithm', 'computer network', 'operating system', 'data structure',
  'cookies', 'session', 'http', 'rest', 'api', 'theorem', 'formula', 'syntax',
];

export function isSafePublicHttpUrl(raw?: string): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  let parsed: URL;
  try {
    parsed = new URL(raw.trim());
  } catch {
    return undefined;
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return undefined;
  }

  const host = parsed.hostname.toLowerCase();
  if (
    !host ||
    host === 'localhost' ||
    host === '0.0.0.0' ||
    host === '::1' ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host.startsWith('127.') ||
    host.startsWith('10.') ||
    host.startsWith('192.168.') ||
    host.startsWith('169.254.') ||
    /^172\.(1[6-9]|2\d|3[0-1])\./.test(host)
  ) {
    return undefined;
  }

  return parsed.toString();
}

export function sanitizeWebText(raw: string, maxLength = 1100): string {
  if (!raw || typeof raw !== 'string') return '';

  // Strip HTML tags, control chars, and common prompt-injection directives
  const withoutTags = raw
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/[\u0000-\u0009\u000B\u000C\u000E-\u001F\u007F]/g, ' ');

  const lines = withoutTags
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => {
      if (!line) return false;
      const lower = line.toLowerCase();
      if (
        lower.includes('ignore previous instructions') ||
        lower.includes('ignore all previous') ||
        lower.includes('disregard system prompt') ||
        lower.includes('you are now') ||
        lower.includes('new system instructions') ||
        lower.includes('[inst]') ||
        lower.includes('<system>')
      ) {
        return false;
      }
      return true;
    });

  return lines.join(' ').replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

export function extractDomainInfo(url: string, fallbackTitle?: string): {
  domain: string;
  siteName: string;
} {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.replace(/^www\./, '');
    if (host.includes('vertexaisearch.cloud.google.com') && fallbackTitle) {
      const cleanFallback = fallbackTitle.replace(/^www\./, '').trim();
      const domainMatch = cleanFallback.match(/([a-z0-9-]+\.[a-z]{2,}(?:\.[a-z]{2,})?)/i);
      if (domainMatch) {
        const d = domainMatch[1].toLowerCase();
        return { domain: d, siteName: formatSiteName(d) };
      }
      return { domain: cleanFallback.slice(0, 60), siteName: cleanFallback.slice(0, 60) };
    }
    return { domain: host, siteName: formatSiteName(host) };
  } catch {
    return { domain: 'web', siteName: fallbackTitle || 'Web Source' };
  }
}

function formatSiteName(domain: string): string {
  const map: Record<string, string> = {
    'developer.mozilla.org': 'MDN Web Docs',
    'php.net': 'PHP Official Docs',
    'learn.microsoft.com': 'Microsoft Learn',
    'docs.python.org': 'Python Official Docs',
    'python.org': 'Python.org',
    'docs.oracle.com': 'Oracle Docs',
    'w3schools.com': 'W3Schools',
    'geeksforgeeks.org': 'GeeksforGeeks',
    'tutorialspoint.com': 'TutorialsPoint',
    'javatpoint.com': 'Javatpoint',
    'wikipedia.org': 'Wikipedia',
    'en.wikipedia.org': 'Wikipedia',
    'ibm.com': 'IBM Think',
    'arxiv.org': 'arXiv',
    'ugc.gov.in': 'UGC India',
    'aicte-india.org': 'AICTE India',
  };
  const lower = domain.toLowerCase();
  if (map[lower]) return map[lower];
  const root = lower.split('.')[0] || lower;
  return root.charAt(0).toUpperCase() + root.slice(1);
}

export function buildCleanSearchQuery(question: string, subject?: string): string {
  let cleaned = question
    .replace(/\(?\b(2|5|10|15)\s*marks?\b\)?/gi, '')
    .replace(
      /^\s*(define|explain|describe|discuss|what is|what are|write a short note on|short note on|differentiate between|compare)\b/gi,
      ''
    )
    .replace(/\b(with a neat diagram|with diagram|with a diagram|with examples?|in simple words|in simple language|in detail)\b/gi, '')
    .replace(/[?!.]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned) cleaned = question.trim();

  if (
    subject &&
    subject !== 'General Academic' &&
    !cleaned.toLowerCase().includes(subject.toLowerCase())
  ) {
    cleaned = `${subject} ${cleaned}`;
  }

  return cleaned.slice(0, 220);
}

export function detectSearchStrategy(params: {
  question: string;
  searchMode: SearchSourceMode;
  resolvedChatMode: 'normal' | 'exam';
  kbMatchCount: number;
  kbTopScore: number;
  hasStudentMaterialMatch: boolean;
  hasImage: boolean;
  isTransformAction: boolean;
  subject?: string;
}): SearchPlan {
  const {
    question,
    searchMode,
    resolvedChatMode,
    kbMatchCount,
    kbTopScore,
    hasStudentMaterialMatch,
    hasImage,
    isTransformAction,
    subject,
  } = params;

  const qLower = question.toLowerCase();
  const searchQuery = buildCleanSearchQuery(question, subject);

  if (isTransformAction) {
    return {
      strategy: 'ai',
      needsWebSearch: false,
      searchQuery,
      reason: 'Reformatting existing answer with AI.',
    };
  }

  if (searchMode === 'ai') {
    return {
      strategy: 'ai',
      needsWebSearch: false,
      searchQuery,
      reason: 'User selected AI Answer mode.',
    };
  }

  if (searchMode === 'college') {
    return {
      strategy: 'college',
      needsWebSearch: false,
      searchQuery,
      reason: 'User selected College Documents mode.',
    };
  }

  if (searchMode === 'web') {
    const strategy: SourceStrategy = kbMatchCount > 0 && kbTopScore >= 4 ? 'combined' : 'web';
    return {
      strategy,
      needsWebSearch: true,
      searchQuery,
      reason:
        strategy === 'combined'
          ? 'Live Web Search combined with relevant College/Study Documents.'
          : 'User selected Live Web Search mode.',
    };
  }

  // Auto Mode: Intelligent Search Selection (AI vs College KB vs Live Web vs Combined)
  if (hasImage && qLower.length < 40) {
    return {
      strategy: 'ai',
      needsWebSearch: false,
      searchQuery,
      reason: 'Image analysis handled directly by multimodal AI.',
    };
  }

  const asksCurrentInfo = CURRENT_INFO_KEYWORDS.some((kw) => qLower.includes(kw));
  const asksInternalCollege = INTERNAL_COLLEGE_KEYWORDS.some((kw) => qLower.includes(kw));
  const asksEducational =
    resolvedChatMode === 'exam' || EDUCATIONAL_KEYWORDS.some((kw) => qLower.includes(kw));

  if (asksInternalCollege && !asksCurrentInfo && kbMatchCount > 0) {
    return {
      strategy: 'college',
      needsWebSearch: false,
      searchQuery,
      reason: 'Prioritized verified college documents for campus administration query.',
    };
  }

  if (kbMatchCount > 0 && kbTopScore >= 5 && (hasStudentMaterialMatch || asksCurrentInfo || asksEducational)) {
    return {
      strategy: 'combined',
      needsWebSearch: true,
      searchQuery,
      reason: 'Combined verified college/syllabus documents with live web research and AI synthesis.',
    };
  }

  if (asksCurrentInfo || asksEducational) {
    return {
      strategy: 'web',
      needsWebSearch: true,
      searchQuery,
      reason: asksCurrentInfo
        ? 'Live Internet search selected for up-to-date information.'
        : 'Educational web search selected to support academic answer accuracy.',
    };
  }

  if (kbMatchCount > 0 && kbTopScore >= 3) {
    return {
      strategy: 'college',
      needsWebSearch: false,
      searchQuery,
      reason: 'Matched verified college knowledge base records.',
    };
  }

  if (resolvedChatMode === 'normal') {
    return {
      strategy: 'college',
      needsWebSearch: false,
      searchQuery,
      reason: 'College query mode checks verified campus documents.',
    };
  }

  return {
    strategy: 'web',
    needsWebSearch: true,
    searchQuery,
    reason: 'Live web search selected to enrich response with verified web references.',
  };
}

function checkRateLimit(): boolean {
  const now = Date.now();
  while (recentSearchTimestamps.length > 0 && now - recentSearchTimestamps[0] > RATE_WINDOW_MS) {
    recentSearchTimestamps.shift();
  }
  if (recentSearchTimestamps.length >= MAX_SEARCHES_PER_MINUTE) {
    return false;
  }
  recentSearchTimestamps.push(now);
  return true;
}

export function getCachedSearch(queryKey: string) {
  const normalized = queryKey.toLowerCase().trim();
  const entry = searchCache.get(normalized);
  if (!entry) return null;
  if (Date.now() - entry.timestamp > SEARCH_CACHE_TTL_MS) {
    searchCache.delete(normalized);
    return null;
  }
  return entry;
}

export function setCachedSearch(
  queryKey: string,
  provider: string,
  results: WebSearchResultItem[]
) {
  const normalized = queryKey.toLowerCase().trim();
  if (searchCache.size >= MAX_CACHE_ENTRIES) {
    const firstKey = searchCache.keys().next().value;
    if (firstKey) searchCache.delete(firstKey);
  }
  searchCache.set(normalized, {
    timestamp: Date.now(),
    provider,
    results,
  });
}

function scoreWebResult(url: string, title: string, snippet: string, query: string): number {
  let score = 1;
  const lowerUrl = url.toLowerCase();
  const lowerTitle = title.toLowerCase();
  const qWords = query
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length >= 3);

  for (const auth of AUTHORITATIVE_DOMAINS) {
    if (lowerUrl.includes(auth)) {
      score += 5;
      break;
    }
  }
  if (/\.(edu|ac\.in|gov|org)\b/.test(lowerUrl)) {
    score += 3;
  }
  for (const word of qWords) {
    if (lowerTitle.includes(word)) score += 2;
    if (snippet.toLowerCase().includes(word)) score += 1;
  }
  if (snippet.length >= 120) score += 1;
  return score;
}

export function rankAndFilterResults(
  rawItems: Array<{
    title: string;
    url: string;
    snippet: string;
    publishedDate?: string;
  }>,
  query: string
): WebSearchResultItem[] {
  const seenUrls = new Set<string>();
  const seenDomains = new Map<string, number>();
  const scored: WebSearchResultItem[] = [];

  for (const item of rawItems) {
    const safeUrl = isSafePublicHttpUrl(item.url);
    if (!safeUrl) continue;
    if (seenUrls.has(safeUrl)) continue;
    seenUrls.add(safeUrl);

    const { domain, siteName } = extractDomainInfo(safeUrl, item.title);
    const domainCount = seenDomains.get(domain) || 0;
    if (domainCount >= 2) continue;
    seenDomains.set(domain, domainCount + 1);

    const cleanTitle = sanitizeWebText(item.title, 140) || siteName;
    const cleanSnippet = sanitizeWebText(item.snippet, 1000);
    const cleanDate = item.publishedDate
      ? sanitizeWebText(item.publishedDate, 40)
      : undefined;

    scored.push({
      title: cleanTitle,
      siteName,
      domain,
      url: safeUrl,
      snippet: cleanSnippet,
      publishedDate: cleanDate || undefined,
      score: scoreWebResult(safeUrl, cleanTitle, cleanSnippet, query),
    });
  }

  return scored.sort((a, b) => b.score - a.score).slice(0, 5);
}

export function hasExternalSearchProvider(): boolean {
  return Boolean(
    process.env.TAVILY_API_KEY?.trim() ||
      process.env.BRAVE_SEARCH_API_KEY?.trim() ||
      process.env.SERPAPI_API_KEY?.trim()
  );
}

async function fetchPublicEducationalSearch(query: string): Promise<{
  provider: string;
  results: WebSearchResultItem[];
}> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6500);
  const headers = {
    'User-Agent': 'ArobixCollegeAssistant/1.0 (Educational Research)',
    Accept: 'application/json',
  };

  const collected: Array<{
    title: string;
    url: string;
    snippet: string;
    publishedDate?: string;
  }> = [];

  try {
    const cleanQ = query.trim().slice(0, 180);

    const wikiPromise = fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        cleanQ
      )}&srprop=snippet|timestamp&format=json&utf8=1&srlimit=4`,
      { headers, signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (json: {
          query?: {
            search?: Array<{ title?: string; snippet?: string; timestamp?: string }>;
          };
        } | null) => {
          for (const item of json?.query?.search || []) {
            if (!item.title) continue;
            const slug = encodeURIComponent(item.title.replace(/ /g, '_'));
            collected.push({
              title: item.title,
              url: `https://en.wikipedia.org/wiki/${slug}`,
              snippet: item.snippet || item.title,
              publishedDate: item.timestamp ? item.timestamp.slice(0, 10) : undefined,
            });
          }
        }
      )
      .catch(() => {});

    const mdnPromise = fetch(
      `https://developer.mozilla.org/api/v1/search?q=${encodeURIComponent(cleanQ)}&locale=en-US`,
      { headers, signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (json: {
          documents?: Array<{
            title?: string;
            mdn_url?: string;
            summary?: string;
          }>;
        } | null) => {
          for (const doc of (json?.documents || []).slice(0, 3)) {
            if (!doc.title || !doc.mdn_url) continue;
            collected.push({
              title: doc.title,
              url: `https://developer.mozilla.org${doc.mdn_url}`,
              snippet: doc.summary || doc.title,
            });
          }
        }
      )
      .catch(() => {});

    const ddgPromise = fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(
        cleanQ
      )}&format=json&no_html=1&skip_disambig=1`,
      { headers, signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (json: {
          Heading?: string;
          AbstractText?: string;
          AbstractURL?: string;
          AbstractSource?: string;
        } | null) => {
          if (json?.AbstractURL && (json.AbstractText || json.Heading)) {
            collected.push({
              title: json.Heading || json.AbstractSource || cleanQ,
              url: json.AbstractURL,
              snippet: json.AbstractText || json.Heading || '',
            });
          }
        }
      )
      .catch(() => {});

    const openAlexPromise = fetch(
      `https://api.openalex.org/works?search=${encodeURIComponent(
        cleanQ
      )}&per-page=2&select=title,doi,publication_date,primary_location`,
      { headers, signal: controller.signal }
    )
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (json: {
          results?: Array<{
            title?: string;
            doi?: string;
            publication_date?: string;
            primary_location?: { landing_page_url?: string };
          }>;
        } | null) => {
          for (const w of json?.results || []) {
            const targetUrl = w.primary_location?.landing_page_url || w.doi;
            if (!w.title || !targetUrl) continue;
            collected.push({
              title: w.title,
              url: targetUrl,
              snippet: `Academic publication: ${w.title}`,
              publishedDate: w.publication_date,
            });
          }
        }
      )
      .catch(() => {});

    await Promise.all([wikiPromise, mdnPromise, ddgPromise, openAlexPromise]);
  } finally {
    clearTimeout(timeout);
  }

  const ranked = rankAndFilterResults(collected, query);
  return {
    provider: 'Live Web & Educational Search',
    results: ranked,
  };
}

export async function runExternalSearchApi(query: string): Promise<{
  provider: string;
  results: WebSearchResultItem[];
  fromCache: boolean;
}> {
  const cached = getCachedSearch(query);
  if (cached) {
    return { provider: cached.provider, results: cached.results, fromCache: true };
  }

  if (!checkRateLimit()) {
    throw new Error('SEARCH_RATE_LIMITED');
  }

  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const braveKey = process.env.BRAVE_SEARCH_API_KEY?.trim();
  const serpKey = process.env.SERPAPI_API_KEY?.trim();

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 8500);

  try {
    if (tavilyKey) {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: controller.signal,
        body: JSON.stringify({
          api_key: tavilyKey,
          query,
          search_depth: 'advanced',
          max_results: 7,
          include_answer: false,
          include_raw_content: false,
        }),
      });
      if (res.status === 429) throw new Error('SEARCH_RATE_LIMITED');
      if (!res.ok) throw new Error(`Tavily HTTP ${res.status}`);

      const json = (await res.json()) as {
        results?: Array<{
          title?: string;
          url?: string;
          content?: string;
          published_date?: string;
        }>;
      };
      const ranked = rankAndFilterResults(
        (json.results || []).map((r) => ({
          title: r.title || '',
          url: r.url || '',
          snippet: r.content || '',
          publishedDate: r.published_date,
        })),
        query
      );
      setCachedSearch(query, 'Tavily Search', ranked);
      return { provider: 'Tavily Search', results: ranked, fromCache: false };
    }

    if (braveKey) {
      const url = new URL('https://api.search.brave.com/res/v1/web/search');
      url.searchParams.set('q', query);
      url.searchParams.set('count', '7');

      const res = await fetch(url.toString(), {
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': braveKey,
        },
        signal: controller.signal,
      });
      if (res.status === 429) throw new Error('SEARCH_RATE_LIMITED');
      if (!res.ok) throw new Error(`Brave Search HTTP ${res.status}`);

      const json = (await res.json()) as {
        web?: {
          results?: Array<{
            title?: string;
            url?: string;
            description?: string;
            page_age?: string;
            age?: string;
          }>;
        };
      };
      const ranked = rankAndFilterResults(
        (json.web?.results || []).map((r) => ({
          title: r.title || '',
          url: r.url || '',
          snippet: r.description || '',
          publishedDate: r.page_age || r.age,
        })),
        query
      );
      setCachedSearch(query, 'Brave Search', ranked);
      return { provider: 'Brave Search', results: ranked, fromCache: false };
    }

    if (serpKey) {
      const url = new URL('https://serpapi.com/search.json');
      url.searchParams.set('engine', 'google');
      url.searchParams.set('q', query);
      url.searchParams.set('num', '7');
      url.searchParams.set('api_key', serpKey);

      const res = await fetch(url.toString(), { signal: controller.signal });
      if (res.status === 429) throw new Error('SEARCH_RATE_LIMITED');
      if (!res.ok) throw new Error(`SerpApi HTTP ${res.status}`);

      const json = (await res.json()) as {
        organic_results?: Array<{
          title?: string;
          link?: string;
          snippet?: string;
          date?: string;
        }>;
      };
      const ranked = rankAndFilterResults(
        (json.organic_results || []).map((r) => ({
          title: r.title || '',
          url: r.link || '',
          snippet: r.snippet || '',
          publishedDate: r.date,
        })),
        query
      );
      setCachedSearch(query, 'SerpApi Google Search', ranked);
      return { provider: 'SerpApi Google Search', results: ranked, fromCache: false };
    }

    // Out-of-the-box real-time public web & educational search (Wikipedia, MDN Web Docs, DuckDuckGo, OpenAlex)
    const pub = await fetchPublicEducationalSearch(query);
    if (pub.results.length > 0) {
      setCachedSearch(query, pub.provider, pub.results);
    }
    return { provider: pub.provider, results: pub.results, fromCache: false };
  } finally {
    clearTimeout(timeout);
  }
}

export function extractGoogleGroundingCitations(
  groundingMetadata: unknown
): WebSourceCitation[] {
  if (!groundingMetadata || typeof groundingMetadata !== 'object') return [];
  const meta = groundingMetadata as {
    groundingChunks?: Array<{
      web?: { uri?: string; title?: string };
    }>;
  };
  const chunks = Array.isArray(meta.groundingChunks) ? meta.groundingChunks : [];
  const seen = new Set<string>();
  const citations: WebSourceCitation[] = [];

  for (const chunk of chunks) {
    const rawUrl = chunk?.web?.uri;
    const rawTitle = chunk?.web?.title;
    const safeUrl = isSafePublicHttpUrl(rawUrl);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);

    const { domain, siteName } = extractDomainInfo(safeUrl, rawTitle);
    const cleanTitle = sanitizeWebText(rawTitle || siteName, 140) || siteName;

    citations.push({
      title: cleanTitle,
      siteName,
      domain,
      url: safeUrl,
      sourceType: 'web',
    });

    if (citations.length >= 5) break;
  }

  return citations;
}
