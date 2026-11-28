import { ApiRequest, ApiResponse, handleApiHealth } from '../serverHandlers';

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  await handleApiHealth(req, res);
}
