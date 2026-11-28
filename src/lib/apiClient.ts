export interface ApiErrorPayload {
  success?: boolean;
  error?: string;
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
    throw new Error(
      `API request to ${endpoint} was redirected to the preview cookie check page (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}). Please reload the page or allow third-party cookies for this preview window.`
    );
  }

  let rawText = '';
  try {
    rawText = await res.text();
  } catch {
    throw new Error(
      `Could not read response from ${endpoint} (HTTP ${res.status}). Please try again.`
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
    if (parsed && typeof parsed.error === 'string' && parsed.error.trim()) {
      throw new Error(parsed.error.trim());
    }

    console.error('[API Response Error] HTTP error response', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      contentType: contentType || 'none',
      redirected: res.redirected,
    });

    if (looksLikeHtml) {
      throw new Error(
        `API endpoint ${endpoint} returned HTML instead of JSON (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}). Verify the backend server is running and /api routes are not falling back to index.html.`
      );
    }

    const snippet = trimmed
      .replace(/\s+/g, ' ')
      .slice(0, 140);
    throw new Error(
      snippet && !isJsonContentType
        ? `Server error from ${endpoint} (HTTP ${res.status}): ${snippet}`
        : `API request to ${endpoint} failed with HTTP ${res.status}.`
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
    throw new Error(
      looksLikeHtml
        ? `API endpoint ${endpoint} returned HTML instead of JSON (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}). Verify the backend server is running and /api routes are not falling back to index.html.`
        : `API endpoint ${endpoint} returned an unexpected response format (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}).`
    );
  }

  if (!parsed) {
    console.error('[API Response Error] Failed to parse JSON payload', {
      endpoint,
      status: res.status,
      statusText: res.statusText,
      contentType: contentType || 'none',
    });
    throw new Error(
      `API endpoint ${endpoint} returned malformed JSON (HTTP ${res.status}, Content-Type: ${contentType || 'unknown'}).`
    );
  }

  if (parsed.success === false) {
    throw new Error(
      parsed.error || `API request to ${endpoint} failed with HTTP ${res.status}.`
    );
  }

  return parsed;
}
