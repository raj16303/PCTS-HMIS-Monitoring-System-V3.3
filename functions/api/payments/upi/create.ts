import { type PagesContext } from '../../../_lib/payment.ts';
import { handleUpiCreate } from '../../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleUpiCreate(context.request, context.env);
}
