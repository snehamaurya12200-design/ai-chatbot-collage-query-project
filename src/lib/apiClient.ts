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

  const rawText = await res.text();
  const trimmed = rawText.trimStart();
  const looksLikeHtml =
    contentType.toLowerCase().includes('text/html') ||
    trimmed.toLowerCase().startsWith('<!doctype') ||
    trimmed.toLowerCase().startsWith('<html');
  const isJsonContentType =
    contentType.toLowerCase().includes('application/json') ||
    contentType.toLowerCase().includes('+json');

  if (!isJsonContentType || looksLikeHtml) {
    console.error('[API Response Error] Non-JSON response received', {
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

  let parsed: T;
  try {
    parsed = JSON.parse(rawText) as T;
  } catch {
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

  if (!res.ok || parsed.success === false) {
    throw new Error(
      parsed.error || `API request to ${endpoint} failed with HTTP ${res.status}.`
    );
  }

  return parsed;
}
