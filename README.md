# MediSystem — AI-Powered Medicine Inventory System

## Prerequisites
- Node.js 18+
- PostgreSQL 14+

## Setup & Run Locally

### 1. Database
Create a PostgreSQL database:
```sql
CREATE DATABASE medicine_inventory_db;
```

### 2. Backend
```bash
cd backend
npm install
```
Edit `.env` — set your `DATABASE_URL` and `OPENAI_API_KEY`.
```bash
npx prisma migrate dev --name init
node prisma/seed.js
npm run dev
```
Backend runs on http://localhost:5000

### 3. Frontend
```bash
cd frontend
npm install
npm start
```
Frontend runs on http://localhost:3000

## Login Credentials (after seed)
| Role | Email | Password |
|------|-------|----------|
| Admin | admin@medisystem.com | Admin@123 |
| Manager 1 | manager1@citypharmacy.com | Manager@123 |
| Manager 2 | manager2@healthplus.com | Manager@123 |
| Seller | seller1@citypharmacy.com | Seller@123 |

## Architecture
- **Frontend**: React 18 + Tailwind CSS + Recharts
- **Backend**: Node.js + Express + Socket.IO
- **Database**: PostgreSQL + Prisma ORM
- **AI**: OpenAI GPT-4o-mini + Statistical Forecasting Engine
- **Real-time**: Socket.IO for live alerts

## Key Features
- QR code + manual medicine batch registration (FEFO)
- Daily sales recording with automatic stock deduction
- AI stockout prediction (Moving Average, WMA, Linear Regression)
- Expiry risk analysis with waste estimation
- Purchase recommendations with trend analysis
- Multi-pharmacy redistribution engine
- AI chatbot (OpenAI) with live inventory context
- Real-time alerts via Socket.IO
- Role-based access: Admin, Pharmacy Manager, Seller
