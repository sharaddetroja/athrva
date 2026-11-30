# Atharva Homeopathy — Clinic Management System

Simple, fast clinic management web app for **Atharva Homeopathy** (*Dr. Kishan Vasaniya & Dr. Nandini Vasaniya*, 2nd Floor, Capital Market, Morbi, Gujarat, India).

## Features

- **Main Dashboard**: Today's patient counts, monthly performance with month selector, fees collected, pending payments, monthly expenses, net income, and follow-up counts.
- **Patient Entry / Visit Register**: 14-field patient register with manual case number, automatic fee/pending/payment-status calculations, returning patient quick-fill, search, and filters.
- **Follow-up Management**: Categories for Due Today, Overdue, Upcoming, and Without Date with 1-click **Add Follow-up Visit** and **Mark Follow-up Completed**.
- **Pending Payments**: Dedicated view with outstanding totals, today's collections, status/date-range filters, and **Collect Payment** modal.
- **Daily Expenses**: Track daily clinic expenses and update monthly net income automatically.
- **Lifetime Local Storage**: Persists all records locally in SQLite (`data/atharva-clinic.db`) using Node's built-in `node:sqlite`, plus JSON backup/restore.

## Running Locally

Requires **Node.js 22+**.

```bash
npm install
npm run build
npm start
```

Then open `http://localhost:3456` (or double-click `Start Atharva Clinic.bat` on Windows).
