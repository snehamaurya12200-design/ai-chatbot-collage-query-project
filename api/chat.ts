import { ApiRequest, ApiResponse, handleApiChat, sendJson } from '../serverHandlers.js';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  try {
    await handleApiChat(req, res);
  } catch (err: unknown) {
    console.error('Unhandled /api/chat error:', err instanceof Error ? err.message : String(err));
    sendJson(res, 500, {
      success: false,
      error: 'Unable to reach the AI assistant right now. Please try again in a moment.',
    });
  }
}
