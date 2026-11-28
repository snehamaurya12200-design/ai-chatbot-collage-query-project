import { ApiRequest, ApiResponse, handleApiChat } from '../serverHandlers';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleApiChat(req, res);
}
