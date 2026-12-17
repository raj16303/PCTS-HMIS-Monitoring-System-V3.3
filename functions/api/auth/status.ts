import { type PagesContext } from '../../_lib/payment.ts';
import { handleAuthStatus } from '../../_lib/handlers.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return handleAuthStatus(context.request, context.env);
}
