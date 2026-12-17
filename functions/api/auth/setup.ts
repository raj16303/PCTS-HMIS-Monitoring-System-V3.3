import { type PagesContext } from '../../_lib/payment.ts';
import { handleAuthSetup } from '../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleAuthSetup(context.request, context.env);
}
