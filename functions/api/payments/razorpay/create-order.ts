import { type PagesContext } from '../../../_lib/payment.ts';
import { handleRazorpayCreateOrder } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleRazorpayCreateOrder(context.request, context.env);
}
