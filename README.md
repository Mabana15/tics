# TIXO — Smart Campus & Lab Resource Issue Tracker

**Tagline:** `RAISE IT. TRACK IT. RESOLVE IT.`

TIXO is an AI-assisted campus issue reporting, technician assignment, and resolution tracking web application built for smart campus operations.

## Architecture Overview

- **Frontend:** React 19 + TypeScript + Vite + Tailwind CSS v4 (`src/`)
- **Backend:** Node.js + Express + TypeScript (`server.ts`, `server/db.ts`, `server/ai.ts`) running natively on port `3000` with Vite middleware in development
- **Database:** SQLite via Node.js built-in `node:sqlite` (`data/tixo.db`)
- **Authentication & Security:** `scrypt` per-user salted password hashing, HMAC-SHA256 signed `Authorization: Bearer` tokens stored in client memory, strict server-side Role-Based Access Control (RBAC), append-only `ticket_history`, validated state machine transitions, and path-traversal protected file uploads (`uploads/`).
- **AI Assistance:** Uses `@google/genai` (`gemini-4-hydrogen`) on the server when `GEMINI_API_KEY` is configured, with a transparent local rule-based fallback when no API key is set.

> Note: Because Python Flask is not pre-installed in this runtime and the single-process platform hosts the full-stack server on port 3000 via `server.ts`, the REST API and SQLite persistence layer are implemented in TypeScript/Express (`server.ts`).

## Setup & Run Instructions

1. Install dependencies:
   ```bash
   npm install
   ```
2. Configure environment variables (optional for local evaluation; see `.env.example`):
   - `GEMINI_API_KEY`: Enables Gemini 4 Hydrogen for draft analysis, smart search, and chat assistant. Without it, TIXO uses its transparent local rule-based analyzer.
   - `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS`: Optional email configuration. Without it, registration and password recovery OTPs use a clearly labelled development-only OTP preview.
3. Start development server:
   ```bash
   npm run dev
   ```
4. Build for production & run:
   ```bash
   npm run build
   npm start
   ```

## Development Demo Accounts (Local Evaluation Only)

The database seeds clearly labelled development demo accounts (not real college accounts) with a 1-click **Demo Sign In** option on each role's login screen:
- **Student:** `STU-2026-101` (Aarav Sharma) / `STU-2026-102` (Priya Nair)
- **Teacher / Staff:** `FAC-2026-042` (Prof. Meera Kulkarni)
- **Technician:** `TECH-2026-001` (Rohan Verma) / `TECH-2026-002` (Kavita Desai)
- **Admin:** `ADM-2026-001` (Vikram Menon)

## Running End-to-End Verification Tests

With the server running on port `3000`, run:
```bash
node scripts/verify_tixo.mjs
```
This tests role isolation, invalid status transitions, invalid technician assignment rejection, mandatory field/resolution/reopen validations, duplicate issue detection, and real SQLite analytics calculations.
