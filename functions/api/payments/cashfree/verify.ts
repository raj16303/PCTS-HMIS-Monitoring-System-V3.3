import { type PagesContext } from '../../../_lib/payment.ts';
import { handleCashfreeVerify } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleCashfreeVerify(context.request, context.env);
}
