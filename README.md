<div align="center">

<img src="public/assets/toolbazaar-banner.png" alt="ToolBazaar — Premium Digital Tools & Online Product Selling Marketplace" width="100%" />

# ⚡ ToolBazaar — Premium Tools & Digital Products Marketplace

**A full-stack, real-time e-commerce storefront & admin platform built for selling digital subscriptions, AI tools, design software, streaming accounts, and instant license keys.**

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=090713" alt="React 19" />
  <img src="https://img.shields.io/badge/TypeScript-5-3178C6?style=for-the-badge&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white" alt="Tailwind CSS 4" />
  <img src="https://img.shields.io/badge/Express-Node.js_22-339933?style=for-the-badge&logo=nodedotjs&logoColor=white" alt="Node.js Express" />
  <img src="https://img.shields.io/badge/Supabase-Auth_%26_Realtime-3ECF8E?style=for-the-badge&logo=supabase&logoColor=090713" alt="Supabase" />
</p>

</div>

---

## ✨ Overview

**ToolBazaar** is a modern, mobile-first and desktop-responsive digital marketplace designed for instant digital product selling. Customers can browse curated categories, compare multi-month subscription plans, pay seamlessly using **My Balance (Wallet Credits)** or **Custom Payment Gateways** (EasyPaisa, JazzCash, USDT TRC20 Crypto, UPI, etc.), receive instant `.txt` credentials or activation keys inside **My Orders**, and submit verified buyer ratings & screenshot reviews.

Store owners get a dedicated **`/admin` Dashboard** with real-time order fulfillment, payment verification, wallet credit management, automatic `.txt` account pools, product/banner/category CRUD, custom logo & QR uploads, and review moderation.

---

## 🚀 Key Features

### 🛍️ Customer Storefront
- **Sleek Mobile & Desktop UX**: Responsive layout with side-by-side category rail + sliding hero banners on desktop, compact floating swipe-to-hide bottom navigation on mobile, and a pinned **Total Price & Buy Now** bar on product pages.
- **Multi-Currency Auto-Geo Pricing**: Automatically detects visitor region (`PK` → **PKR**, `IN` → **INR**, international → **USD**) with one-tap manual currency switching.
- **Product Detail Experience**: Interactive 4-tab view (**Product Details**, **Features**, **Reviews**, **FAQ**), multi-duration subscription plans (`1 Month`, `3 Months`, `1 Year`) with automatic discount badges, wishlist saving, and live stock tracking.
- **Dual Checkout System**:
  - **My Balance (Wallet Credits)**: Real-time server-verified credit balance with atomic deduction and instant order activation.
  - **Payment Gateways**: Admin-configurable gateways with account number copy, QR code display, Transaction ID (TRX) submission, and payment proof screenshot upload.
- **Promo Codes**: Built-in and admin-editable VIP coupon support (`SAVE10`, `TOOLS15`, `BAZAAR20`, or custom store VIP code).
- **My Orders & Instant Delivery**: View purchased subscriptions, copy activation keys, inspect delivered account credentials, download `.txt` account files, and track pending gateway verifications in real time.
- **Verified Buyer Reviews & Ratings**: Verified purchasers can rate delivered products (1–5 stars + optional screenshot). Reviews appear across products sorted newest-first with progressive **View All / View More (+10)** loading.

### 🛡️ Admin Panel (`/admin`)
- **Responsive Sidebar & Mobile Drawer**: Full mobile-friendly slide-out navigation drawer and sticky desktop sidebar.
- **Products & Plans Manager**: Create/edit/delete products, upload custom product icons/logos, manage stock counts, pricing, discounts, and configure `automatic` vs `manual` delivery per plan.
- **Automatic `.txt` Account Pool**: Bulk-upload account credentials per product & plan for zero-touch instant delivery after payment approval.
- **Orders & Payment Verification**: Approve or reject gateway payments (auto-delivering pooled accounts on approval), or manually fulfill orders with custom credentials / `.txt` attachments.
- **Users & Wallet Credits**: View signed-in Google users and adjust **ToolBazaar Credits** in real time.
- **Payment Gateways Manager**: Add, edit, toggle, or reorder custom payment methods (PKR, INR, USD) with QR code uploads.
- **Reviews Moderation & Scheduling**: Approve, reject, or add admin-scheduled reviews with custom dates and screenshots.
- **Banners, Categories & Store Settings**: Full live control over promotional banners, category metadata, store name, tagline, support email, and VIP promo code.

---

## 🏗️ Tech Stack & Architecture

| Layer | Technology |
| :--- | :--- |
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, Lucide Icons |
| **Backend API** | Express (`server.ts`) running natively on Node.js 22 ESM |
| **Database & Auth** | Supabase (PostgreSQL, Google OAuth, Realtime Subscriptions, Storage) |
| **Security** | Server-authoritative checkout pricing & atomic wallet deduction, HMAC-signed Admin sessions, verified Supabase Bearer token checks, strict media upload validation |

### Project Structure

```text
├── server.ts                  # Express server, verified customer APIs & protected /api/admin/* routes
├── supabase/
│   └── schema.sql             # Complete PostgreSQL schema, RLS policies & Realtime setup
├── src/
│   ├── App.tsx                # Storefront router, real-time sync & checkout orchestration
│   ├── components/
│   │   ├── TopBar.tsx         # Brand header, live search, notifications & menu trigger
│   │   ├── BottomNav.tsx      # Compact swipe-to-hide mobile dock & desktop command pill
│   │   ├── ToolCard.tsx       # Digital product cards with live stock & discount badges
│   │   ├── ToolDetailModal.tsx# Full product view, plans, overall reviews & pinned Buy Now dock
│   │   ├── CartDrawer.tsx     # 2-step checkout (Cart + My Balance / Payment Gateways)
│   │   ├── OrdersView.tsx     # Order history, .txt downloads & verified buyer review modal
│   │   ├── ProfileView.tsx    # Google profile, live ToolBazaar Credits & saved wishlist
│   │   ├── AdminPanel.tsx     # Complete /admin dashboard & mobile drawer
│   │   └── admin/             # Modular admin tabs (Products, Orders, Gateways, Reviews, etc.)
│   ├── services/              # Auth, storefront API & admin API clients
│   └── utils/                 # Pure checkout, review, auth, geo-currency & validation logic + unit tests
└── public/                    # Static assets & uploaded media storage
```

---

## ⚙️ Getting Started

### 1. Clone & Install Dependencies

```bash
git clone https://github.com/zeeshanhifi1-hue/ToolBazaarAi.git
cd ToolBazaarAi
npm install
```

### 2. Configure Your Own Supabase Environment Variables

Copy `.env.example` to `.env` (or configure Secrets in your deployment platform). **No secrets or admin passwords are stored in the repository or `.env`** — every deployment must connect its own Supabase project before going live:

```env
# Public Supabase Configuration (Storefront + Google OAuth)
NEXT_PUBLIC_SUPABASE_URL="https://your-project.supabase.co"
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="your-supabase-publishable-or-anon-key"

# Server-Only Secret (NEVER expose to browser)
SUPABASE_SERVICE_ROLE_KEY="your-supabase-service-role-key"
```

### 3. Automatic Database Schema & Admin Setup

1. Start/deploy the app with your Supabase environment variables configured.
2. If your Supabase tables have not been created yet, the website automatically displays the **Supabase Database Setup** screen with the complete one-click copyable SQL code ([`supabase/schema.sql`](supabase/schema.sql)).
3. Paste and run the SQL in **Supabase Dashboard → SQL Editor → New Query** — the app detects the new tables automatically and goes live!
4. Create your **Admin Username & Password** directly from the setup screen (or `/admin`) — credentials are securely hashed (`scrypt`) and stored in real time inside your Supabase `public.admin_accounts` table.
5. Enable **Google** under **Supabase → Authentication → Providers** and add your deployed URL to **Redirect URLs**.

### 4. Run Locally or Deploy to Production

```bash
# Development server (port 3000)
npm run dev

# Typecheck & Production build
npm run lint
npm run build

# Start production server (Node.js 22+)
NODE_ENV=production npm start
```

---

## 🧪 Running Unit Tests

```bash
npx tsx --test src/utils/checkoutLogic.test.ts src/utils/reviewLogic.test.ts
```

---

<div align="center">

**Built with ⚡ for fast, secure, and scalable digital product selling.**

</div>
