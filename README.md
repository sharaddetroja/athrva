# Atharva Homeopathy — Clinic Management System

Simple, fast clinic management web app for **Atharva Homeopathy** (*Dr. Kishan Vasaniya & Dr. Nandini Vasaniya*, 2nd Floor, Capital Market, Morbi, Gujarat, India).

## Features

- **Main Dashboard**: Today's patient counts, monthly performance with month selector, fees collected, pending payments, monthly expenses, net income, and follow-up counts.
- **Patient Entry / Visit Register**: 14-field patient register with manual case number, automatic fee/pending/payment-status calculations, returning patient quick-fill, search, and filters.
- **Follow-up Management**: Categories for Due Today, Overdue, Upcoming, and Without Date with 1-click **Add Follow-up Visit** and **Mark Follow-up Completed**.
- **Pending Payments**: Dedicated view with outstanding totals, today's collections, status/date-range filters, and **Collect Payment** modal.
- **Daily Expenses**: Track daily clinic expenses and update monthly net income automatically.
- **Cloud Sync (Vercel + PostgreSQL)** & **Local SQLite**: Syncs across laptop, mobile, and shared links using PostgreSQL (`api/index.js` + `DATABASE_URL`) when deployed on Vercel, or saves locally in SQLite (`data/atharva-clinic.db`) when run on a local PC.

## Deploying on Vercel (Laptop + Mobile Sync)

1. Push this repo to GitHub and import into **Vercel**.
2. In your Vercel Project → **Storage** tab → **Create Database** → choose **Neon (Serverless Postgres)** (Free plan) and connect it to the project (or paste any Neon/Supabase Postgres `DATABASE_URL` under **Settings → Environment Variables**).
3. *(Optional)* Add `CLINIC_PIN` in Environment Variables to lock the clinic URL with a PIN.
4. Click **Redeploy** — database tables are created automatically on first load.

## Running Locally

Requires **Node.js 22+**.

```bash
npm install
npm run build
npm start
```

Then open `http://localhost:3456` (or double-click `Start Atharva Clinic.bat` on Windows).
