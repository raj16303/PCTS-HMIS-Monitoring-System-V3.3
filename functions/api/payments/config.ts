import { type PagesContext } from '../../_lib/payment.ts';
import { handleConfig } from '../../_lib/handlers.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return handleConfig(context.request, context.env);
}
