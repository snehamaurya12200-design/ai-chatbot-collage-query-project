export type ApiErrorCategory =
  | 'network'
  | 'timeout'
  | 'rate_limit'
  | 'missing_config'
  | 'auth'
  | 'provider'
  | 'not_found'
  | 'bad_request'
  | 'backend';

export interface ApiErrorPayload {
  success?: boolean;
  error?: string;
  errorCode?: string;
}

export class ApiClientError extends Error {
  readonly category: ApiErrorCategory;
  readonly status?: number;
  readonly errorCode?: string;

  constructor(
    message: string,
    options: { category: ApiErrorCategory; status?: number; errorCode?: string }
  ) {
    super(message);
    this.name = 'ApiClientError';
    this.category = options.category;
    this.status = options.status;
    this.errorCode = options.errorCode;
  }
}

function categorizeApiError(status: number, errorCode?: string): ApiErrorCategory {
  if (errorCode === 'MISSING_API_KEY') return 'missing_config';
  if (errorCode === 'RATE_LIMIT' || status === 429) return 'rate_limit';
  if (errorCode === 'AI_AUTH_ERROR' || errorCode === 'AUTH_INVALID' || status === 401 || status === 403) {
    return 'auth';
  }
  if (errorCode === 'AI_TIMEOUT' || status === 504) return 'timeout';
  if (
    errorCode === 'AI_UNAVAILABLE' ||
    errorCode === 'AI_PROVIDER_ERROR' ||
    errorCode === 'MODEL_NOT_FOUND' ||
    status === 502 ||
    status === 503
  ) {
    return 'provider';
  }
  if (status === 404) return 'not_found';
  if (status === 400 || status === 413 || errorCode === 'INVALID_REQUEST' || errorCode === 'PAYLOAD_TOO_LARGE') {
    return 'bad_request';
  }
  return 'backend';
}

export async function parseApiJsonResponse<T extends ApiErrorPayload>(
  res: Response,
  endpoint: string
): Promise<T> {
  const contentType = res.headers.get('content-type') || '';

  if (res.redirected && res.url.includes('__cookie_check')) {
    console.error('[API Response Error] Preview session cookie check intercepted API request', {
      endpoint,
      status: res.status,
      redirectedUrl: res.url,
      contentType: contentType || 'none',
    });
    throw new ApiClientError(
      `API request to ${endpoint} was redirected to the preview cookie check page (HTTP ${res.status}). Please reload the page or allow third-party cookies for this preview window.`,
      { category: 'auth', status: res.status, errorCode: 'COOKIE_REDIRECT' }
    );
  }

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    throw new ApiClientError(
      `Could not read response from ${endpoint} (HTTP ${res.status}). Please try again.`,
      { category: 'network', status: res.status }
    );
  }

  const trimmed = rawText.trim();
  const lowerContentType = contentType.toLowerCase();
  const looksLikeHtml =
    lowerContentType.includes('text/html') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html');
  const isJsonContentType =
    lowerContentType.includes('application/json') ||
    lowerContentType.includes('+json');
  const looksLikeJsonObject = trimmed.startsWith('{') && trimmed.endsWith('}');

  let parsed: T | null = null;
  if (isJsonContentType || (!looksLikeHtml && looksLikeJsonObject)) {
    try {
      parsed = JSON.parse(trimmed || '{}') as T;
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    const serverErrorCode = parsed && typeof parsed.errorCode === 'string' ? parsed.errorCode : undefined;
    const category = categorizeApiError(res.status, serverErrorCode);

    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      throw new ApiClientError(parsed.error.trim(), {
        category,
        status: res.status,
        errorCode: serverErrorCode,
      });
    }

    console.error('[API Response Error] HTTP error response', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      contentType: contentType || 'none',
      redirected: res.redirected,
    });

    if (res.status === 404) {
      throw new ApiClientError(
        `API endpoint ${endpoint} was not found (HTTP 404). Verify backend routing is active.`,
        { category: 'not_found', status: 404 }
      );
    }

    if (looksLikeHtml) {
      throw new ApiClientError(
        `API endpoint ${endpoint} returned HTML instead of JSON (HTTP ${res.status}). Verify the backend server is running and /api routes are not falling back to index.html.`,
        { category: 'backend', status: res.status }
      );
    }

    if (res.status === 504) {
      throw new ApiClientError(
        'The AI request timed out on the server (HTTP 504). Please try a shorter question or retry.',
        { category: 'timeout', status: 504 }
      );
    }

    const snippet = trimmed
      .replace(/\s+/g, ' ')
      .slice(0, 140);
    throw new ApiClientError(
      snippet && !isJsonContentType
        ? `Server error from ${endpoint} (HTTP ${res.status}): ${snippet}`
        : `Backend error from ${endpoint} (HTTP ${res.status}). Please try again.`,
      { category, status: res.status, errorCode: serverErrorCode }
    );
  }

  if (!isJsonContentType || looksLikeHtml) {
    console.error('[API Response Error] Non-JSON success response received', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      contentType: contentType || 'none',
      redirected: res.redirected,
    });
    throw new ApiClientError(
      looksLikeHtml
        ? `API endpoint ${endpoint} returned HTML instead of JSON (HTTP ${res.status}). Verify the backend server is running and /api routes are not falling back to index.html.`
        : `API endpoint ${endpoint} returned an unexpected response format (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}).`,
      { category: 'backend', status: res.status }
    );
  }

  if (!parsed) {
    console.error('[API Response Error] Failed to parse JSON payload', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      contentType: contentType || 'none',
    });
    throw new ApiClientError(
      `API endpoint ${endpoint} returned malformed JSON (HTTP ${res.status}).`,
      { category: 'backend', status: res.status }
    );
  }

  if (parsed.success === false) {
    const serverErrorCode = typeof parsed.errorCode === 'string' ? parsed.errorCode : undefined;
    throw new ApiClientError(
      parsed.error || `API request to ${endpoint} failed with HTTP ${res.status}.`,
      {
        category: categorizeApiError(res.status, serverErrorCode),
        status: res.status,
        errorCode: serverErrorCode,
      }
    );
  }

  return parsed;
}

export async function fetchApiJson<T extends ApiErrorPayload>(
  endpoint: string,
  init: RequestInit,
  timeoutMs = 45000
): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);

  let res: Response;
  try {
    res = await fetch(endpoint, {
      ...init,
      signal: controller.signal,
    });
  } catch (err: unknown) {
    window.clearTimeout(timer);
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiClientError(
        'The request timed out before the AI assistant finished responding. Please retry or try a shorter prompt.',
        { category: 'timeout', status: 504, errorCode: 'CLIENT_TIMEOUT' }
      );
    }
    const isOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    throw new ApiClientError(
      isOffline
        ? 'You appear to be offline. Check your internet connection and try again.'
        : `Network error: could not reach ${endpoint}. Ensure your connection and backend server are running.`,
      { category: 'network', errorCode: 'NETWORK_ERROR' }
    );
  }

  window.clearTimeout(timer);
  return parseApiJsonResponse<T>(res, endpoint);
}
