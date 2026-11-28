import { ApiRequest, ApiResponse, handleApiParsePdf } from '../serverHandlers';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleApiParsePdf(req, res);
}
