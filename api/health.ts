import { ApiRequest, ApiResponse, handleApiHealth, sendJson } from '../serverHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    await handleApiHealth(req, res);
  } catch (err: unknown) {
    console.error('Unhandled /api/health error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      success: false,
      error: 'Health check failed unexpectedly.',
    });
  }
}
