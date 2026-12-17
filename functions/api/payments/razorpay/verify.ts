import { type PagesContext } from '../../../_lib/payment.ts';
import { handleRazorpayVerify } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleRazorpayVerify(context.request, context.env);
}
