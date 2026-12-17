export interface Env {
  RAZORPAY_KEY_ID?: string;
  RAZORPAY_KEY_SECRET?: string;
  CASHFREE_APP_ID?: string;
  CASHFREE_SECRET_KEY?: string;
  CASHFREE_ENV?: string;
  MERCHANT_UPI_ID?: string;
  MERCHANT_NAME?: string;
  REPORT_PRICE_INR?: string;
  PAYMENT_SIGNING_SECRET?: string;
  ADMIN_PASSCODE?: string;
  STAFF_PASSCODE?: string;
  CUSTOM_DOMAIN?: string;
}

export interface PagesContext {
  request: Request;
  env: Env;
  params?: Record<string, string>;
}

export interface ReportScope {
  district: string;
  block: string;
  sector: string;
  facility: string;
}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

export function jsonResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
    },
  });
}

export function cleanText(v: unknown, maxLen = 160): string {
  return String(v ?? '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function parseScope(body: Record<string, unknown>): ReportScope | null {
  const district = cleanText(body.district, 120);
  const block = cleanText(body.block, 120);
  const sector = cleanText(body.sector, 120);
  const facility = cleanText(body.facility, 160);
  if (!district || !block || !sector || !facility) return null;
  return { district, block, sector, facility };
}

export function scopeKey(scope: ReportScope): string {
  return [scope.district, scope.block, scope.sector, scope.facility]
    .map((s) => s.toLowerCase().trim())
    .join('||');
}

export function getPriceInr(env: Env): number {
  const raw = Number(env.REPORT_PRICE_INR || '29');
  if (!Number.isFinite(raw) || raw < 1 || raw > 50000) return 29;
  return Math.round(raw);
}

export function getMerchantName(env: Env): string {
  return cleanText(env.MERCHANT_NAME || 'RS TechWorld', 80) || 'RS TechWorld';
}

export function getDomain(env: Env): string {
  return cleanText(env.CUSTOM_DOMAIN || 'pcts.rstechworld.men', 120) || 'pcts.rstechworld.men';
}

export function getCashfreeBase(env: Env): { url: string; mode: 'sandbox' | 'production' } {
  const isSandbox = String(env.CASHFREE_ENV || '').trim().toUpperCase() === 'SANDBOX';
  return {
    url: isSandbox ? 'https://sandbox.cashfree.com/pg' : 'https://api.cashfree.com/pg',
    mode: isSandbox ? 'sandbox' : 'production',
  };
}

export function isValidUpiId(upi: string): boolean {
  return /^[a-zA-Z0-9._-]{2,128}@[a-zA-Z0-9.-]{2,64}$/.test(upi.trim());
}

export function isValidUtr(utr: string): boolean {
  const cleaned = utr.trim();
  if (!/^[A-Za-z0-9]{10,32}$/.test(cleaned)) return false;
  if (/^(.)\1+$/.test(cleaned)) return false;
  if (cleaned === '123456789012' || cleaned === '012345678901') return false;
  return true;
}

export function randomHex(byteCount = 8): string {
  const buf = new Uint8Array(byteCount);
  crypto.getRandomValues(buf);
  return Array.from(buf, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function getSigningSecret(env: Env): string {
  const configured = cleanText(env.PAYMENT_SIGNING_SECRET, 256);
  if (configured) return configured;
  const g = globalThis as unknown as { __pctsEphemeralSecret?: string };
  if (!g.__pctsEphemeralSecret) {
    g.__pctsEphemeralSecret = randomHex(32);
  }
  return g.__pctsEphemeralSecret;
}

function toBase64Url(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
    const b64 = str.replace(/-/g, '+').replace(/_/g, '/') + pad;
    const bin = atob(b64);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  } catch {
    return null;
  }
}

export async function hmacHex(secret: string, message: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return Array.from(new Uint8Array(sig), (b) => b.toString(16).padStart(2, '0')).join('');
}

export async function sha256Hex(message: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', encoder.encode(message));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

export function timingSafeEqualStr(a: string, b: string): boolean {
  const ab = encoder.encode(a);
  const bb = encoder.encode(b);
  if (ab.length !== bb.length) return false;
  let diff = 0;
  for (let i = 0; i < ab.length; i++) {
    diff |= ab[i] ^ bb[i];
  }
  return diff === 0;
}

export async function constantTimeSecretMatch(input: string, expected: string): Promise<boolean> {
  if (!expected) return false;
  const [h1, h2] = await Promise.all([sha256Hex(input), sha256Hex(expected)]);
  return timingSafeEqualStr(h1, h2);
}

export interface UnlockReceiptPayload {
  scopeKey: string;
  scope: ReportScope;
  gateway: 'razorpay' | 'cashfree' | 'upi';
  orderId: string;
  paymentId: string;
  amountInr: number;
  iat: number;
  exp: number;
}

export async function signUnlockToken(env: Env, payload: UnlockReceiptPayload): Promise<string> {
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacHex(getSigningSecret(env), body);
  return `${body}.${sig}`;
}

export async function verifyUnlockToken(
  env: Env,
  token: string,
  expectedScope?: ReportScope
): Promise<UnlockReceiptPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = await hmacHex(getSigningSecret(env), body);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  const raw = fromBase64Url(body);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decoder.decode(raw)) as UnlockReceiptPayload;
    if (!parsed || typeof parsed.exp !== 'number' || Date.now() > parsed.exp) return null;
    if (expectedScope && parsed.scopeKey !== scopeKey(expectedScope)) return null;
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthTokenPayload {
  user: string;
  role: 'admin' | 'user';
  iat: number;
  exp: number;
}

export async function signAuthToken(env: Env, user: string, role: 'admin' | 'user'): Promise<string> {
  const now = Date.now();
  const payload: AuthTokenPayload = {
    user,
    role,
    iat: now,
    exp: now + 1000 * 60 * 60 * 12,
  };
  const body = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const sig = await hmacHex(getSigningSecret(env), body);
  return `${body}.${sig}`;
}

export async function verifyAuthToken(env: Env, token: string): Promise<AuthTokenPayload | null> {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  const expectedSig = await hmacHex(getSigningSecret(env), body);
  if (!timingSafeEqualStr(sig, expectedSig)) return null;
  const raw = fromBase64Url(body);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decoder.decode(raw)) as AuthTokenPayload;
    if (!parsed || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function buildPublicGatewayConfig(env: Env) {
  const rzpKeyId = cleanText(env.RAZORPAY_KEY_ID, 128);
  const rzpSecret = cleanText(env.RAZORPAY_KEY_SECRET, 128);
  const cfAppId = cleanText(env.CASHFREE_APP_ID, 128);
  const cfSecret = cleanText(env.CASHFREE_SECRET_KEY, 128);
  const cf = getCashfreeBase(env);
  const upiId = cleanText(env.MERCHANT_UPI_ID, 128);

  return {
    domain: getDomain(env),
    merchantName: getMerchantName(env),
    priceInr: getPriceInr(env),
    razorpay: {
      enabled: Boolean(rzpKeyId && rzpSecret),
      keyId: rzpKeyId || '',
    },
    cashfree: {
      enabled: Boolean(cfAppId && cfSecret),
      env: cf.mode,
    },
    upi: {
      enabled: isValidUpiId(upiId),
      upiId: isValidUpiId(upiId) ? upiId : '',
    },
    authConfigured: Boolean(cleanText(env.ADMIN_PASSCODE, 128) || cleanText(env.STAFF_PASSCODE, 128)),
  };
}
