import { type PagesContext } from '../../../_lib/payment.ts';
import { handleCashfreeCreateOrder } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleCashfreeCreateOrder(context.request, context.env);
}
