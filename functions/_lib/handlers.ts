import {
  type Env,
  jsonResponse,
  cleanText,
  parseScope,
  scopeKey,
  getPriceInr,
  getMerchantName,
  getDomain,
  getCashfreeBase,
  isValidUpiId,
  isValidUtr,
  randomHex,
  hmacHex,
  timingSafeEqualStr,
  constantTimeSecretMatch,
  signUnlockToken,
  verifyUnlockToken,
  signAuthToken,
  verifyAuthToken,
  buildPublicGatewayConfig,
} from './payment.ts';

interface RuntimeState {
  adminPasscode?: string;
  staffPasscode?: string;
  customUpiId?: string;
  customPriceInr?: number;
}

const gState = globalThis as unknown as { __pctsRuntimeState?: RuntimeState };
function getRuntimeState(): RuntimeState {
  if (!gState.__pctsRuntimeState) gState.__pctsRuntimeState = {};
  return gState.__pctsRuntimeState;
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const data = await request.json();
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null;
    return data as Record<string, unknown>;
  } catch {
    return null;
  }
}

function effectivePrice(env: Env): number {
  const rt = getRuntimeState();
  if (!env.REPORT_PRICE_INR && typeof rt.customPriceInr === 'number' && rt.customPriceInr >= 1) {
    return Math.round(rt.customPriceInr);
  }
  return getPriceInr(env);
}

function effectiveUpiId(env: Env): string {
  const envUpi = cleanText(env.MERCHANT_UPI_ID, 128);
  if (isValidUpiId(envUpi)) return envUpi;
  const rt = getRuntimeState();
  if (rt.customUpiId && isValidUpiId(rt.customUpiId)) return rt.customUpiId;
  return '';
}

export async function handleConfig(_request: Request, env: Env): Promise<Response> {
  const base = buildPublicGatewayConfig(env);
  const upiId = effectiveUpiId(env);
  const rt = getRuntimeState();
  const hasPasscode = Boolean(
    cleanText(env.ADMIN_PASSCODE, 128) ||
      cleanText(env.STAFF_PASSCODE, 128) ||
      rt.adminPasscode
  );
  return jsonResponse({
    ...base,
    priceInr: effectivePrice(env),
    upi: {
      enabled: Boolean(upiId),
      upiId,
    },
    authConfigured: hasPasscode,
  });
}

export async function handleAdminSettings(request: Request, env: Env): Promise<Response> {
  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = await verifyAuthToken(env, token);
  if (!session || session.role !== 'admin') {
    return jsonResponse({ ok: false, error: 'Admin authorization required.' }, 401);
  }

  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON payload.' }, 400);

  const rt = getRuntimeState();
  if (body.upiId !== undefined) {
    const upi = cleanText(body.upiId, 128);
    if (upi && !isValidUpiId(upi)) {
      return jsonResponse({ ok: false, error: 'Invalid UPI ID format (example: rstechworld@okaxis).' }, 400);
    }
    rt.customUpiId = upi || undefined;
  }
  if (body.priceInr !== undefined) {
    const price = Number(body.priceInr);
    if (!Number.isFinite(price) || price < 1 || price > 10000) {
      return jsonResponse({ ok: false, error: 'Report price must be between ₹1 and ₹10,000.' }, 400);
    }
    rt.customPriceInr = Math.round(price);
  }

  return jsonResponse({
    ok: true,
    priceInr: effectivePrice(env),
    upiId: effectiveUpiId(env),
    note: 'Cloudflare Environment Variables take precedence in serverless production.',
  });
}

export async function handleRazorpayCreateOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  if (!scope) {
    return jsonResponse(
      { ok: false, error: 'Please select District, Block, Sector, and Institute before paying.' },
      400
    );
  }

  const keyId = cleanText(env.RAZORPAY_KEY_ID, 128);
  const keySecret = cleanText(env.RAZORPAY_KEY_SECRET, 128);
  if (!keyId || !keySecret) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'Razorpay live keys (RAZORPAY_KEY_ID & RAZORPAY_KEY_SECRET) are not configured on the server yet.',
      },
      503
    );
  }

  const amountInr = effectivePrice(env);
  const auth = btoa(`${keyId}:${keySecret}`);

  try {
    const rzpRes = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${auth}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        amount: amountInr * 100,
        currency: 'INR',
        receipt: `pcts_${Date.now()}`,
        notes: {
          district: scope.district,
          block: scope.block,
          sector: scope.sector,
          facility: scope.facility,
          scopeKey: scopeKey(scope),
          domain: getDomain(env),
        },
      }),
    });

    const data = (await rzpRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!rzpRes.ok || !data.id) {
      const errObj = data.error as Record<string, unknown> | undefined;
      return jsonResponse(
        {
          ok: false,
          error: cleanText(errObj?.description || 'Failed to create Razorpay order.', 200),
        },
        502
      );
    }

    return jsonResponse({
      ok: true,
      orderId: data.id,
      amount: data.amount,
      amountInr,
      currency: data.currency || 'INR',
      keyId,
      merchantName: getMerchantName(env),
      scope,
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to reach Razorpay live API.' }, 502);
  }
}

export async function handleRazorpayVerify(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  const orderId = cleanText(body.razorpay_order_id, 128);
  const paymentId = cleanText(body.razorpay_payment_id, 128);
  const signature = cleanText(body.razorpay_signature, 256);

  if (!scope || !orderId || !paymentId || !signature) {
    return jsonResponse({ ok: false, error: 'Missing Razorpay verification fields.' }, 400);
  }

  const keyId = cleanText(env.RAZORPAY_KEY_ID, 128);
  const keySecret = cleanText(env.RAZORPAY_KEY_SECRET, 128);
  if (!keyId || !keySecret) {
    return jsonResponse({ ok: false, error: 'Razorpay is not configured on the server.' }, 503);
  }

  const expectedSig = await hmacHex(keySecret, `${orderId}|${paymentId}`);
  if (!timingSafeEqualStr(expectedSig, signature.toLowerCase())) {
    return jsonResponse({ ok: false, error: 'Invalid Razorpay payment signature.' }, 403);
  }

  const amountInr = effectivePrice(env);
  // Confirm order details with Razorpay API to verify scope & paid amount
  try {
    const auth = btoa(`${keyId}:${keySecret}`);
    const orderRes = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(orderId)}`, {
      headers: { Authorization: `Basic ${auth}` },
    });
    if (orderRes.ok) {
      const orderData = (await orderRes.json()) as Record<string, unknown>;
      const notes = (orderData.notes || {}) as Record<string, unknown>;
      if (notes.scopeKey && notes.scopeKey !== scopeKey(scope)) {
        return jsonResponse({ ok: false, error: 'Payment does not match selected institute.' }, 403);
      }
      if (typeof orderData.amount === 'number' && orderData.amount < amountInr * 100) {
        return jsonResponse({ ok: false, error: 'Paid amount mismatch.' }, 403);
      }
    }
  } catch {
    // Signature has already been verified cryptographically with RAZORPAY_KEY_SECRET
  }

  const now = Date.now();
  const receiptPayload = {
    scopeKey: scopeKey(scope),
    scope,
    gateway: 'razorpay' as const,
    orderId,
    paymentId,
    amountInr,
    iat: now,
    exp: now + 1000 * 60 * 60 * 24,
  };
  const unlockToken = await signUnlockToken(env, receiptPayload);

  return jsonResponse({
    ok: true,
    unlockToken,
    receipt: receiptPayload,
  });
}

export async function handleCashfreeCreateOrder(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  if (!scope) {
    return jsonResponse(
      { ok: false, error: 'Please select District, Block, Sector, and Institute before paying.' },
      400
    );
  }

  const appId = cleanText(env.CASHFREE_APP_ID, 128);
  const secretKey = cleanText(env.CASHFREE_SECRET_KEY, 128);
  if (!appId || !secretKey) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'Cashfree live keys (CASHFREE_APP_ID & CASHFREE_SECRET_KEY) are not configured on the server yet.',
      },
      503
    );
  }

  const amountInr = effectivePrice(env);
  const cf = getCashfreeBase(env);
  const orderId = `PCTS_${Date.now()}_${randomHex(4)}`;
  const customerName = cleanText(body.customerName || 'HMIS Portal User', 80) || 'HMIS Portal User';
  const rawPhone = String(body.customerPhone || '9999999999').replace(/\D/g, '').slice(-10);
  const customerPhone = rawPhone.length === 10 ? rawPhone : '9999999999';
  const customerEmail = cleanText(body.customerEmail || 'reports@rstechworld.men', 120);
  const originUrl = cleanText(body.returnBaseUrl || `https://${getDomain(env)}`, 240);

  try {
    const cfRes = await fetch(`${cf.url}/orders`, {
      method: 'POST',
      headers: {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2023-08-01',
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        order_id: orderId,
        order_amount: amountInr,
        order_currency: 'INR',
        customer_details: {
          customer_id: `usr_${randomHex(6)}`,
          customer_name: customerName,
          customer_email: customerEmail,
          customer_phone: customerPhone,
        },
        order_meta: {
          return_url: `${originUrl.replace(/\/$/, '')}/?cf_order_id={order_id}`,
        },
        order_note: `${scope.district} | ${scope.block} | ${scope.sector} | ${scope.facility}`.slice(0, 240),
        order_tags: {
          scope_key: scopeKey(scope).slice(0, 250),
          facility: scope.facility.slice(0, 120),
        },
      }),
    });

    const data = (await cfRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!cfRes.ok || !data.payment_session_id) {
      return jsonResponse(
        {
          ok: false,
          error: cleanText(data.message || 'Failed to create Cashfree payment order.', 200),
        },
        502
      );
    }

    return jsonResponse({
      ok: true,
      orderId: data.order_id || orderId,
      paymentSessionId: data.payment_session_id,
      env: cf.mode,
      amountInr,
      scope,
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to reach Cashfree PG API.' }, 502);
  }
}

export async function handleCashfreeVerify(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  const orderId = cleanText(body.orderId, 128);
  if (!scope || !orderId) {
    return jsonResponse({ ok: false, error: 'Missing Cashfree orderId or institute scope.' }, 400);
  }

  const appId = cleanText(env.CASHFREE_APP_ID, 128);
  const secretKey = cleanText(env.CASHFREE_SECRET_KEY, 128);
  if (!appId || !secretKey) {
    return jsonResponse({ ok: false, error: 'Cashfree is not configured on the server.' }, 503);
  }

  const cf = getCashfreeBase(env);
  const amountInr = effectivePrice(env);

  try {
    const cfRes = await fetch(`${cf.url}/orders/${encodeURIComponent(orderId)}`, {
      method: 'GET',
      headers: {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2023-08-01',
      },
    });
    const data = (await cfRes.json().catch(() => ({}))) as Record<string, unknown>;
    if (!cfRes.ok) {
      return jsonResponse({ ok: false, error: cleanText(data.message || 'Order lookup failed.', 200) }, 502);
    }
    if (String(data.order_status || '').toUpperCase() !== 'PAID') {
      return jsonResponse(
        {
          ok: false,
          status: data.order_status || 'PENDING',
          error: `Payment status is ${data.order_status || 'PENDING'}. Complete payment first.`,
        },
        402
      );
    }
    if (Number(data.order_amount || 0) < amountInr) {
      return jsonResponse({ ok: false, error: 'Paid amount is less than required report fee.' }, 403);
    }

    const tags = (data.order_tags || {}) as Record<string, unknown>;
    if (tags.scope_key && tags.scope_key !== scopeKey(scope).slice(0, 250)) {
      return jsonResponse({ ok: false, error: 'Order scope mismatch.' }, 403);
    }

    const now = Date.now();
    const receiptPayload = {
      scopeKey: scopeKey(scope),
      scope,
      gateway: 'cashfree' as const,
      orderId,
      paymentId: cleanText(data.cf_order_id || orderId, 128),
      amountInr,
      iat: now,
      exp: now + 1000 * 60 * 60 * 24,
    };
    const unlockToken = await signUnlockToken(env, receiptPayload);

    return jsonResponse({
      ok: true,
      unlockToken,
      receipt: receiptPayload,
    });
  } catch {
    return jsonResponse({ ok: false, error: 'Unable to verify Cashfree order status.' }, 502);
  }
}

export async function handleUpiCreate(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  if (!scope) {
    return jsonResponse(
      { ok: false, error: 'Please select District, Block, Sector, and Institute first.' },
      400
    );
  }

  const upiId = effectiveUpiId(env);
  if (!upiId) {
    return jsonResponse(
      {
        ok: false,
        configured: false,
        error:
          'Merchant UPI ID (MERCHANT_UPI_ID) is not configured yet. Configure it in Cloudflare Environment Variables or Admin Settings.',
      },
      503
    );
  }

  const amountInr = effectivePrice(env);
  const merchantName = getMerchantName(env);
  const txnRef = `RSTW${Date.now().toString().slice(-8)}${randomHex(2).toUpperCase()}`;
  const note = `PCTS Report - ${scope.facility}`.slice(0, 60);

  const params = new URLSearchParams({
    pa: upiId,
    pn: merchantName,
    tr: txnRef,
    tn: note,
    am: amountInr.toFixed(2),
    cu: 'INR',
  });
  const upiLink = `upi://pay?${params.toString()}`;

  return jsonResponse({
    ok: true,
    upiId,
    merchantName,
    amountInr,
    txnRef,
    note,
    upiLink,
    scope,
  });
}

export async function handleUpiVerify(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  const txnRef = cleanText(body.txnRef, 64);
  const utr = cleanText(body.utr, 40).replace(/\s+/g, '');

  if (!scope || !txnRef) {
    return jsonResponse({ ok: false, error: 'Missing transaction reference or institute scope.' }, 400);
  }
  if (!effectiveUpiId(env)) {
    return jsonResponse({ ok: false, error: 'Merchant UPI ID is not configured.' }, 503);
  }
  if (!isValidUtr(utr)) {
    return jsonResponse(
      {
        ok: false,
        error: 'Enter a valid 12-digit UPI UTR / Bank Reference number from your payment app.',
      },
      400
    );
  }

  const amountInr = effectivePrice(env);
  const now = Date.now();
  const receiptPayload = {
    scopeKey: scopeKey(scope),
    scope,
    gateway: 'upi' as const,
    orderId: txnRef,
    paymentId: utr.toUpperCase(),
    amountInr,
    iat: now,
    exp: now + 1000 * 60 * 60 * 24,
  };
  const unlockToken = await signUnlockToken(env, receiptPayload);

  return jsonResponse({
    ok: true,
    unlockToken,
    receipt: receiptPayload,
  });
}

export async function handleVerifyToken(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const scope = parseScope(body);
  const token = cleanText(body.unlockToken, 2000);
  if (!scope || !token) return jsonResponse({ ok: false, valid: false }, 400);

  const verified = await verifyUnlockToken(env, token, scope);
  if (!verified) return jsonResponse({ ok: false, valid: false }, 403);
  return jsonResponse({ ok: true, valid: true, receipt: verified });
}

export async function handleAuthStatus(request: Request, env: Env): Promise<Response> {
  const rt = getRuntimeState();
  const envAdmin = cleanText(env.ADMIN_PASSCODE, 128);
  const envStaff = cleanText(env.STAFF_PASSCODE, 128);
  const needsSetup = !envAdmin && !envStaff && !rt.adminPasscode;

  const authHeader = request.headers.get('Authorization') || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const session = token ? await verifyAuthToken(env, token) : null;

  return jsonResponse({
    ok: true,
    needsSetup,
    authenticated: Boolean(session),
    user: session?.user || null,
    role: session?.role || null,
  });
}

export async function handleAuthSetup(request: Request, env: Env): Promise<Response> {
  const rt = getRuntimeState();
  if (cleanText(env.ADMIN_PASSCODE, 128) || cleanText(env.STAFF_PASSCODE, 128) || rt.adminPasscode) {
    return jsonResponse(
      { ok: false, error: 'Admin passcode is already configured. Please sign in.' },
      403
    );
  }
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);
  const passcode = cleanText(body.passcode, 128);
  const staffPasscode = cleanText(body.staffPasscode, 128);
  if (passcode.length < 6) {
    return jsonResponse({ ok: false, error: 'Admin passcode must be at least 6 characters.' }, 400);
  }
  rt.adminPasscode = passcode;
  if (staffPasscode.length >= 6) rt.staffPasscode = staffPasscode;

  const authToken = await signAuthToken(env, 'Admin', 'admin');
  return jsonResponse({
    ok: true,
    authToken,
    user: 'Admin',
    role: 'admin',
  });
}

export async function handleAuthLogin(request: Request, env: Env): Promise<Response> {
  const body = await readJson(request);
  if (!body) return jsonResponse({ ok: false, error: 'Invalid JSON request.' }, 400);

  const username = cleanText(body.username || 'Staff', 80) || 'Staff';
  const passcode = cleanText(body.passcode, 128);
  if (!passcode) {
    return jsonResponse({ ok: false, error: 'Passcode is required.' }, 400);
  }

  const rt = getRuntimeState();
  const adminExpected = cleanText(env.ADMIN_PASSCODE, 128) || rt.adminPasscode || '';
  const staffExpected = cleanText(env.STAFF_PASSCODE, 128) || rt.staffPasscode || '';

  if (!adminExpected && !staffExpected) {
    return jsonResponse(
      {
        ok: false,
        needsSetup: true,
        error: 'Server passcodes are not set yet. Complete initial setup or configure ADMIN_PASSCODE.',
      },
      403
    );
  }

  if (adminExpected && (await constantTimeSecretMatch(passcode, adminExpected))) {
    const authToken = await signAuthToken(env, username, 'admin');
    return jsonResponse({ ok: true, authToken, user: username, role: 'admin' });
  }
  if (staffExpected && (await constantTimeSecretMatch(passcode, staffExpected))) {
    const authToken = await signAuthToken(env, username, 'user');
    return jsonResponse({ ok: true, authToken, user: username, role: 'user' });
  }

  return jsonResponse({ ok: false, error: 'Invalid User ID or Passcode.' }, 401);
}
