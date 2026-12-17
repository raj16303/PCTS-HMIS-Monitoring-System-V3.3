import { type PagesContext } from '../../../_lib/payment.ts';
import { handleUpiVerify } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleUpiVerify(context.request, context.env);
}
