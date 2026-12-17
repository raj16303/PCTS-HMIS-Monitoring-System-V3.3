import { type PagesContext } from '../../_lib/payment.ts';
import { handleAdminSettings } from '../../_lib/handlers.ts';

export async function onRequestPost(context: PagesContext): Promise<Response> {
  return handleAdminSettings(context.request, context.env);
}
