# E-Bayad — Electronic Boarding House, Rental, and Payment System

Foundation skeleton: FastAPI backend, React frontend, DB models/migrations, and a working
Google OAuth + JWT auth flow with role-based access control. Feature pages (room CRUD, payment
tables, reports, etc.) are placeholders to be built next.

## Prerequisites

- Python 3.11+
- Node.js 20+
- MySQL (XAMPP works for local dev)
- A Google OAuth 2.0 Client ID (see [Google Cloud Console](https://console.cloud.google.com/apis/credentials))

## Backend setup

```bash
cd backend
python -m venv .venv
.venv\Scripts\activate        # Windows
pip install -r requirements.txt
copy .env.example .env        # then fill in real values
```

Edit `.env`:
- `DATABASE_URL` — point at your local MySQL/XAMPP database (create the `ebayad` schema first)
- `GOOGLE_CLIENT_ID` — from Google Cloud Console
- `JWT_SECRET_KEY` — a long random string

Run migrations and start the server:

```bash
alembic upgrade head
uvicorn app.main:app --reload
```

API docs available at `http://localhost:8000/docs`.

## Frontend setup

```bash
cd frontend
npm install
copy .env.example .env        # then fill in real values
npm run dev
```

Edit `.env`:
- `VITE_API_BASE_URL` — defaults to `http://localhost:8000/api/v1`
- `VITE_GOOGLE_CLIENT_ID` — same Google OAuth Client ID as the backend

App runs at `   `.

## Auth flow

There is no public registration. An Admin must create a client's account first (with their
Google email) before that person can sign in. Signing in with Google:

- **Account approved** → signed in, redirected to the appropriate dashboard
- **Account pending** → "Waiting for Admin Approval"
- **No matching account** → "No approved account found."

All authorization is enforced server-side via JWT + role checks (`app/api/deps.py`) — the
frontend route guards are for navigation UX only.

## Project structure

See [backend/app](backend/app) and [frontend/src](frontend/src) for the FastAPI and React source
trees respectively.

run at 
## http://localhost:5173
