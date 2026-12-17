import { type PagesContext } from '../../_lib/payment.ts';
import { handleVerifyToken } from '../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleVerifyToken(context.request, context.env);
}
