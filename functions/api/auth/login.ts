import { type PagesContext } from '../../_lib/payment.ts';
import { handleAuthLogin } from '../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleAuthLogin(context.request, context.env);
}
