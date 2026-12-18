# PCTS & HMIS Portal — Cloudflare Pages Deployment Guide (`pcts.rstechworld.men`)

**Developed by RS TechWorld**

Yeh guide aapko is complete web app ko **Cloudflare Pages** par deploy karne aur aapke domain **`rstechworld.men`** par subdomain **`pcts.rstechworld.men`** live karne ke liye step-by-step instructions deti hai.

---

## Step 1: Cloudflare Pages Project Banaye (GitHub ya Direct Upload)

### Option A — GitHub Repository Connect Karein (Recommended)
1. Is project ZIP ki saari files ko ek GitHub repo me push karein.
2. **Cloudflare Dashboard** kholein → **Workers & Pages** → **Create** → **Pages** → **Connect to Git**.
3. Apna GitHub repository select karein.
4. Build settings me yeh fill karein:
   - **Project name:** `pcts-rstechworld-men`
   - **Production branch:** `main`
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
5. **Save and Deploy** par click karein.

### Option B — Wrangler CLI se Direct Deploy Karein
```bash
npm install
npm run build
npx wrangler pages deploy dist --project-name=pcts-rstechworld-men
```

> **Important:** Cloudflare Pages Dashboard me sirf `dist/` folder ko browser se "Upload assets" (Direct Upload) karne par `/functions/api/*` upload nahi hota (aur Login/Payment APIs JSON ki jagah HTML error deti hain). Hamesha **Connect to Git** ya **`npx wrangler pages deploy dist`** use karein taaki `/functions/api/*` edge functions automatically deploy hon.

---

## Step 2: Subdomain `pcts.rstechworld.men` Connect Karein

1. Cloudflare Pages me apne project (`pcts-rstechworld-men`) par jaayein → **Custom domains** tab → **Set up a custom domain**.
2. Type karein: `pcts.rstechworld.men` → **Continue**.
3. Agar `rstechworld.men` domain pehle se aapke Cloudflare account me hai:
   - Cloudflare automatic ek **CNAME** record add kar dega:
     - **Type:** `CNAME`
     - **Name:** `pcts`
     - **Target:** `pcts-rstechworld-men.pages.dev`
     - **Proxy status:** Proxied (Orange cloud)
4. Agar DNS kisi aur registrar (GoDaddy / Namecheap / Hostinger) par hai:
   - Apne DNS panel me `CNAME` record add karein: `pcts` → `pcts-rstechworld-men.pages.dev`.
5. 1–2 minute me SSL Certificate automatically **Active** ho jaayega aur `https://pcts.rstechworld.men` live chalne lagega.

---

## Step 3: Live Payment Gateways (Razorpay, Cashfree, UPI ID) & Admin Security Configure Karein

Cloudflare Dashboard → **Workers & Pages** → `pcts-rstechworld-men` → **Settings** → **Variables and Secrets** → **Production & Preview** dono me yeh variables add karein:

| Variable Name | Type | Description / Example |
|---|---|---|
| `CUSTOM_DOMAIN` | Plain text | `pcts.rstechworld.men` |
| `MERCHANT_NAME` | Plain text | `RS TechWorld` |
| `REPORT_PRICE_INR` | Plain text | `29` (per report download fee in INR) |
| `MERCHANT_UPI_ID` | Plain text | Aapka business UPI ID (e.g. `rstechworld@okaxis`) |
| `RAZORPAY_KEY_ID` | Text / Secret | Razorpay Dashboard → Account & Settings → API Keys (`rzp_live_...`) |
| `RAZORPAY_KEY_SECRET` | **Secret (Encrypt)** | Razorpay Live Key Secret |
| `CASHFREE_APP_ID` | Text / Secret | Cashfree PG Dashboard → Developers → API Keys |
| `CASHFREE_SECRET_KEY` | **Secret (Encrypt)** | Cashfree Live Secret Key |
| `CASHFREE_ENV` | Plain text | `PRODUCTION` (ya testing ke liye `SANDBOX`) |
| `PAYMENT_SIGNING_SECRET` | **Secret (Encrypt)** | Strong random 64-char hex string (`openssl rand -hex 32`) |
| `ADMIN_PASSCODE` | **Secret (Encrypt)** | Staff / Admin dashboard login password |
| `STAFF_PASSCODE` | **Secret (Encrypt)** | Optional staff viewer passcode |

> **Important:** Variables add karne ke baad **Deployments** tab me jaakar latest deployment ko **Retry deployment** karein taaki naye environment secrets activate ho sakein.

---

## Step 4: Razorpay & Cashfree Domain Whitelist Check

1. **Razorpay Dashboard**: Account Settings → Website Details / Domains me `https://pcts.rstechworld.men` verify kar lein.
2. **Cashfree Dashboard**: PG → Developers → Whitelist Domains me `pcts.rstechworld.men` add karein.

---

## Local Testing (Preview)

```bash
cp .env.example .env
# .env me keys bharein
npm install
npm run dev
```

Local server `http://localhost:3000` par chalega.

---

**Developed by RS TechWorld**
