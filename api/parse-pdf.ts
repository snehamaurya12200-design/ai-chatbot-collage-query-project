import { ApiRequest, ApiResponse, handleApiParsePdf, sendJson } from '../serverHandlers.js';

export const maxDuration = 60;

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    await handleApiParsePdf(req, res);
  } catch (err: unknown) {
    console.error('Unhandled /api/parse-pdf error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      success: false,
      errorCode: 'INTERNAL_ERROR',
      error: 'Unexpected backend error while processing the PDF document.',
    });
  }
}
