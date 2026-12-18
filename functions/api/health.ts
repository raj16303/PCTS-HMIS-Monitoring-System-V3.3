import { jsonResponse, getDomain, type PagesContext } from '../_lib/payment.ts';

export async function onRequestGet(context: PagesContext): Promise<Response> {
  return jsonResponse({
    ok: true,
    runtime: 'cloudflare-pages',
    domain: getDomain(context.env),
  });
}
