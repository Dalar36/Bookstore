import {apiError} from '../http';
import {purchaseBook} from '../services/purchase';
import {parsePurchase} from '../services/validate-purchase';

// The write guard already ran in src/index.ts before this handler.
export async function handleCreateOrder(request: Request, env: Env): Promise<Response> {
  let body: unknown;
  try { body = await request.json(); } catch { return apiError(400, 'INVALID_INPUT', 'Request body must be valid JSON.'); }
  const parsed = parsePurchase(body);
  if (!parsed.ok) return apiError(400, 'INVALID_INPUT', parsed.message);
  const result = await purchaseBook(env.DB, parsed.value);
  if (!result.ok) return apiError(result.status, result.code, result.message);
  return Response.json(result.receipt, {status: result.status, headers: {'Cache-Control': 'no-store'}});
}
