import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { type Env } from './functions/_lib/payment.ts';
import {
  handleConfig,
  handleAdminSettings,
  handleRazorpayCreateOrder,
  handleRazorpayVerify,
  handleCashfreeCreateOrder,
  handleCashfreeVerify,
  handleUpiCreate,
  handleUpiVerify,
  handleVerifyToken,
  handleAuthStatus,
  handleAuthSetup,
  handleAuthLogin,
} from './functions/_lib/handlers.ts';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

function buildEnv(): Env {
  return {
    RAZORPAY_KEY_ID: process.env.RAZORPAY_KEY_ID,
    RAZORPAY_KEY_SECRET: process.env.RAZORPAY_KEY_SECRET,
    CASHFREE_APP_ID: process.env.CASHFREE_APP_ID,
    CASHFREE_SECRET_KEY: process.env.CASHFREE_SECRET_KEY,
    CASHFREE_ENV: process.env.CASHFREE_ENV,
    MERCHANT_UPI_ID: process.env.MERCHANT_UPI_ID,
    MERCHANT_NAME: process.env.MERCHANT_NAME,
    REPORT_PRICE_INR: process.env.REPORT_PRICE_INR,
    PAYMENT_SIGNING_SECRET: process.env.PAYMENT_SIGNING_SECRET,
    ADMIN_PASSCODE: process.env.ADMIN_PASSCODE,
    STAFF_PASSCODE: process.env.STAFF_PASSCODE,
    CUSTOM_DOMAIN: process.env.CUSTOM_DOMAIN || 'pcts.rstechworld.men',
  };
}

function adaptHandler(
  fn: (request: Request, env: Env) => Promise<Response>
): express.RequestHandler {
  return async (req, res, next) => {
    try {
      const protocol = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'http';
      const host = req.headers.host || 'localhost:3000';
      const fullUrl = `${protocol}://${host}${req.originalUrl}`;

      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (typeof v === 'string') headers.set(k, v);
        else if (Array.isArray(v)) headers.set(k, v.join(', '));
      }

      const init: RequestInit = {
        method: req.method,
        headers,
      };
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        init.body = JSON.stringify(req.body ?? {});
      }

      const webReq = new Request(fullUrl, init);
      const webRes = await fn(webReq, buildEnv());

      res.status(webRes.status);
      webRes.headers.forEach((val, key) => {
        res.setHeader(key, val);
      });
      const text = await webRes.text();
      res.send(text);
    } catch (err) {
      next(err);
    }
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', true);
  app.use(express.json({ limit: '1mb' }));

  // Live Payment & Auth API routes (exact parity with Cloudflare Pages Functions)
  app.get('/api/payments/config', adaptHandler(handleConfig));
  app.post('/api/payments/admin-settings', adaptHandler(handleAdminSettings));
  app.post('/api/payments/razorpay/create-order', adaptHandler(handleRazorpayCreateOrder));
  app.post('/api/payments/razorpay/verify', adaptHandler(handleRazorpayVerify));
  app.post('/api/payments/cashfree/create-order', adaptHandler(handleCashfreeCreateOrder));
  app.post('/api/payments/cashfree/verify', adaptHandler(handleCashfreeVerify));
  app.post('/api/payments/upi/create', adaptHandler(handleUpiCreate));
  app.post('/api/payments/upi/verify', adaptHandler(handleUpiVerify));
  app.post('/api/payments/verify-token', adaptHandler(handleVerifyToken));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'node-express', domain: process.env.CUSTOM_DOMAIN || 'pcts.rstechworld.men' });
  });

  app.get('/api/auth/status', adaptHandler(handleAuthStatus));
  app.post('/api/auth/setup', adaptHandler(handleAuthSetup));
  app.post('/api/auth/login', adaptHandler(handleAuthLogin));

  // Never let unmatched /api/* routes fall through to SPA HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ ok: false, error: 'API endpoint not found.' });
  });

  // Always return JSON for body-parser or middleware errors on /api/*
  app.use((err: unknown, req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (req.path.startsWith('/api')) {
      const msg = err instanceof Error ? err.message : 'Server API error';
      res.status(400).json({ ok: false, error: msg });
      return;
    }
    next(err);
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir, {
      setHeaders: (res, filePath) => {
        if (filePath.endsWith('index.html')) {
          res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
        }
      },
    }));
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT || 3000);
  app.listen(port, '0.0.0.0', () => {
    console.log(`PCTS & HMIS Portal (RS TechWorld) running on http://0.0.0.0:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
