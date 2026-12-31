# 🎬 Cinema Booking App

A full-stack movie ticket booking website. Customers browse movies, choose seats on a live seat map, add popcorn and drinks, pay through VNPay and receive an e-ticket with a QR code by email. An AI assistant answers questions using the cinema's real data. Admins run the cinema from a dashboard and check tickets in by scanning the QR code.

The backend is a REST API built with **Express 5, TypeScript, Prisma and PostgreSQL**. The frontend is a **React 19 + Vite** single-page app. The interface is in Vietnamese.

**Live demo:** https://thientruongcinema.onrender.com (free hosting: the first request can take about a minute to wake the server up)

![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?logo=typescript&logoColor=white)
![Node.js](https://img.shields.io/badge/Node.js-5FA04E?logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express_5-000000?logo=express&logoColor=white)
![Prisma](https://img.shields.io/badge/Prisma-2D3748?logo=prisma&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![React](https://img.shields.io/badge/React_19-61DAFB?logo=react&logoColor=black)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-06B6D4?logo=tailwindcss&logoColor=white)

## Contents

- [Features](#features)
- [Technical highlights](#technical-highlights)
- [Tech stack](#tech-stack)
- [Project structure](#project-structure)
- [Database](#database)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Tests](#tests)
- [Deployment](#deployment)
- [API overview](#api-overview)

## Features

### Customers
- **Account**: sign up with a 6-digit code sent by email, sign in with a password or with Google, reset a forgotten password, edit the profile and avatar
- **Movies**: now showing and coming soon, search by title (with or without Vietnamese accents), filter by genre and age rating, trailers, 1–5 star ratings
- **Showtimes** by date and cinema
- **Seat map** showing free, held and booked seats, with the type and price of each seat. Up to 8 seats per booking, held for 5 minutes with a countdown
- **Food and drinks**: combos, popcorn, drinks, snacks and meals, added at checkout
- **Payment** through the VNPay gateway (sandbox) or a demo QR option
- **E-ticket** with a booking code and a QR code, on the website and by email
- **Cancellation** of a paid order up to 9 hours before the showtime, with a 100% refund and email updates
- **AI assistant** that suggests movies, showtimes with enough free seats and combos
- **Dark mode** and layouts for phones

### Admins
- **Dashboard**: revenue, tickets per day, best-selling movies, today's showtimes and latest orders
- Manage movies, genres, cinemas, rooms, seat types (ticket prices), showtimes and food
- Create a room by entering rows × columns: all its seats are generated automatically. Single seats can be removed and restored
- Orders: search, filter by status, confirm refunds
- **Ticket check-in**: scan the QR code with a camera or type the booking code. Each order can be checked in once
- View customers, lock or unlock accounts

## Technical highlights

### No double booking, even under concurrent requests

When a showtime is created, the system creates one `Ticket` row for every seat in the room. Holding seats is then a single **conditional `UPDATE` inside a transaction**: it only touches tickets that are free, or whose previous hold has expired.

```ts
// backend/src/modules/booking/bookingService.ts (simplified)
await prisma.$transaction(async (tx) => {
  const { count } = await tx.ticket.updateMany({
    where: {
      showtimeId,
      seatId: { in: seatIds },
      OR: [{ status: 'available' }, { status: 'locked', lockedUntil: { lte: now } }],
    },
    data: { status: 'locked', lockedByUserId: userId, lockedUntil },
  });

  // Fewer rows than requested: someone else got a seat first -> roll everything back
  if (count !== seatIds.length) throw new AppError(SEATS_TAKEN_MESSAGE, 409);
});
```

If two customers click the same seat at the same moment, PostgreSQL locks the ticket row for the first transaction. The second one waits, then sees the seat is already held, updates fewer rows and is rolled back with **HTTP 409**.

```mermaid
sequenceDiagram
    participant A as Customer A
    participant B as Customer B
    participant API as Booking API
    participant DB as PostgreSQL
    A->>API: Hold seat C5
    B->>API: Hold seat C5
    API->>DB: UPDATE ticket for A (seat free?)
    API->>DB: UPDATE ticket for B (waits for A's row lock)
    DB-->>API: A: 1 row updated, commit
    API-->>A: 200, seat held for 5 minutes
    DB-->>API: B: 0 rows updated, rollback
    API-->>B: 409, seat already taken
```

Other booking rules:
- Expired holds can be taken by other customers immediately, with no cron job
- A customer can hold seats in only one showtime at a time
- Changing the selected seats keeps the original 5-minute deadline, so the timer can't be reset forever
- Online sales close 15 minutes before the showtime starts
- Prices are saved on the order, so later price changes don't affect old bookings

### Payments that are recorded exactly once

1. Checkout creates a pending order. The customer has 10 minutes to pay, and the seats are kept 2 minutes longer in case the result arrives late.
2. The customer pays on VNPay. The result comes back through a server-to-server call (IPN) and through the browser redirect.
3. Both are verified with an **HMAC-SHA512** signature and the amount, then applied under a row lock, so repeated or simultaneous notifications change the order only once.
4. If the money arrives after the hold expired, the ticket is still issued when the seats are free. Otherwise the payment is marked for a refund and the seats are never sold twice.

Refunds can be sent to VNPay's refund API or made by hand and confirmed by an admin.

### AI assistant with tool calling

- The model can call three **read-only** tools: search movies, search showtimes with free seats, and read the food menu. It has no way to hold seats, book, pay or cancel.
- Every link in an answer is checked on the server: only real pages, movies and showtimes still on sale stay clickable.
- Questions unrelated to the cinema get a fixed reply.
- Only signed-in customers can use it: 20 questions a day and 5 a minute each, 100 a day for the whole site.
- No account or order data is sent to the AI service. Emails, phone numbers, booking codes and card numbers typed by the customer are masked first. Conversations are not stored on the server.
- It runs on [Groq](https://groq.com) with open models. If one model fails or runs out of quota, the next one is used. If all fail, the customer gets a fallback answer with useful links.

### Showtime scheduling

A new showtime is rejected if it:
- is in the past, or ends after midnight
- falls outside the movie's release and end dates
- uses a room that is inactive
- overlaps another showtime in the same room, including a **15-minute cleaning break**

A showtime that already has bookings can't be edited.

### Security

- Passwords are hashed with **bcrypt**, and the hash is never returned by the API
- **JWT** authentication (7-day tokens). The user is read again from the database on every request, so locking an account takes effect immediately. Changing the password signs out every old session
- Limits on failed logins, verification codes, emails sent and AI questions
- Customers can only open their own bookings: other booking IDs return 404
- Request bodies are validated with **Zod**, `helmet` sets secure HTTP headers and CORS only accepts the project's website
- Secret keys stay on the backend

## Tech stack

| Layer | Technologies |
| --- | --- |
| Backend | Node.js, Express 5, TypeScript, Prisma ORM 6, Zod, JSON Web Token, bcrypt, helmet, express-rate-limit |
| Database | PostgreSQL, Prisma Migrate |
| Frontend | React 19, TypeScript, Vite, React Router 7, Tailwind CSS 4, React Hook Form, Axios, qrcode.react, jsQR |
| External services | VNPay (sandbox), Gmail API, Google Sign-In, Groq |
| Testing | Node.js test runner, embedded PostgreSQL |
| Hosting | Render (website and API), Aiven (PostgreSQL) |

## Project structure

```
Cinema-Booking-App/
├── backend/
│   ├── .env.example           # every environment variable, with notes
│   ├── prisma/
│   │   ├── schema.prisma      # 18 models
│   │   ├── migrations/        # Prisma Migrate history
│   │   └── seed.ts            # default seat type + admin account
│   ├── src/
│   │   ├── app.ts             # Express app, routes, error handler
│   │   ├── config/            # Prisma client, business constants
│   │   ├── middlewares/       # authentication, validation, rate limits, error handler
│   │   ├── modules/           # one folder per feature (14 modules)
│   │   └── utils/             # VNPay, email, AI, JWT, date and time helpers
│   └── tests/                 # booking, payment, refund and AI assistant tests
└── frontend/
    └── src/
        ├── api/               # one Axios module per resource
        ├── pages/             # customer pages, account/ and admin/
        ├── components/
        ├── context/           # authentication state
        ├── hooks/
        ├── types/
        └── utils/
```

Each backend module follows the same layers: **route** (URL and middlewares) → **controller** (HTTP in/out) → **service** (business rules and database access), with a **validator** holding its Zod schemas.

## Database

```mermaid
erDiagram
    CINEMA ||--o{ ROOM : has
    ROOM ||--o{ SEAT : contains
    SEAT_TYPE ||--o{ SEAT : "sets price of"
    ROOM ||--o{ SHOWTIME : hosts
    MOVIE ||--o{ SHOWTIME : "is shown in"
    MOVIE ||--o{ MOVIE_GENRE : has
    GENRE ||--o{ MOVIE_GENRE : groups
    SHOWTIME ||--o{ TICKET : "one per seat"
    SEAT ||--o{ TICKET : "sold as"
    BOOKING |o--o{ TICKET : includes
    USER ||--o{ BOOKING : makes
    SHOWTIME ||--o{ BOOKING : "booked for"
    USER |o--o{ TICKET : "holds (locked)"
    BOOKING ||--o{ PAYMENT : "paid by"
    BOOKING ||--o{ BOOKING_FOOD : includes
    FOOD ||--o{ BOOKING_FOOD : "ordered as"
    USER ||--o{ RATING : gives
    MOVIE ||--o{ RATING : receives
    USER ||--o{ PASSWORD_RESET : requests
    USER ||--o{ CHAT_USAGE : "daily AI questions"
```

`PendingRegistration` (not shown) keeps sign-ups that are waiting for their email code. A unique constraint on showtime + seat guarantees one ticket per seat per showtime.

## Getting started

### Prerequisites

- [Git](https://git-scm.com)
- [Node.js](https://nodejs.org) 20.19+ or 22.12+
- [PostgreSQL](https://www.postgresql.org/download/) on your computer, or a free hosted database (for example Aiven)

VNPay, Gmail and Groq accounts are **optional**. Without them the app still runs, see [Environment variables](#environment-variables).

### 1. Clone and install

```bash
git clone https://github.com/NguyenDacTheDuc/Cinema-Booking-App.git
cd Cinema-Booking-App
npm install                  # tool that runs backend and frontend together
npm install --prefix backend
npm install --prefix frontend
```

### 2. Create a database

Create an empty database named `cinemabooking` with pgAdmin, or in a terminal:

```bash
psql -U postgres -c "CREATE DATABASE cinemabooking;"
```

### 3. Configure the backend

Copy `backend/.env.example` to `backend/.env`:

```bash
cp backend/.env.example backend/.env        # macOS, Linux, Git Bash
copy backend\.env.example backend\.env      # Windows Command Prompt
```

Open `backend/.env` and set these values. The example file has two `DATABASE_URL` lines: keep only the one you use.

```env
DATABASE_URL="postgresql://postgres:YOUR_PASSWORD@localhost:5432/cinemabooking"
JWT_SECRET="a-long-random-string"
ADMIN_EMAIL="admin@example.com"
ADMIN_PASSWORD="choose-a-strong-password"
```

This command prints a random string for `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### 4. Create the tables and the admin account

```bash
cd backend
npx prisma migrate deploy    # create all tables and the sample food menu
npx prisma generate          # generate the Prisma client
npx prisma db seed           # default seat type + admin account
cd ..
```

### 5. Run

```bash
npm run dev
```

- Website: http://localhost:5173
- API: http://localhost:3000/api

### 6. Add the first data

The database starts without movies or cinemas. Sign in with `ADMIN_EMAIL` and `ADMIN_PASSWORD`, open `/admin`, then create in this order: **genres → movies → a cinema → a room → showtimes**.

### Updating an existing copy

```bash
git pull
npm install --prefix backend
npm install --prefix frontend
cd backend
npx prisma migrate deploy
npx prisma generate
```

### Common problems

| Problem | Solution |
| --- | --- |
| `Can't reach database server` | Check that PostgreSQL is running and that the password and port in `DATABASE_URL` are correct. Special characters in the password must be URL-encoded (`@` becomes `%40`) |
| `EPERM` during `prisma generate` on Windows | Stop the running backend, then run the command again |
| No verification email arrives | Without Gmail settings the code is printed in the backend terminal |
| The website can't reach the API | Check `VITE_API_URL` (frontend) and `CORS_ORIGINS` (backend) |

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL connection string |
| `JWT_SECRET` | Yes | Secret used to sign login tokens |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | For the seed | Admin account created by `npx prisma db seed` |
| `PORT` | No | API port, default `3000` |
| `CORS_ORIGINS` | No | Websites allowed to call the API, separated by commas |
| `GMAIL_CLIENT_ID`, `GMAIL_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `EMAIL_FROM` | No | Send emails through the Gmail API. Empty: codes are printed in the terminal in development, ticket emails are skipped |
| `VNPAY_TMN_CODE`, `VNPAY_HASH_SECRET` | No | VNPay sandbox account. Empty: only the demo QR option is available |
| `VNPAY_URL`, `VNPAY_API_URL` | No | Other VNPay addresses, default sandbox |
| `AI_API_KEY` | No | Groq API key. Empty: the AI assistant is hidden |
| `AI_BASE_URL`, `AI_MODELS` | No | Another service with the same chat/completions format, and its models separated by commas |
| `GOOGLE_CLIENT_ID` | No | Your own Google client ID. Also change it in `frontend/src/utils/google.ts` |

### Frontend (`frontend/.env`)

| Variable | Required | Description |
| --- | --- | --- |
| `VITE_API_URL` | No | API address, default `http://localhost:3000/api` |

Never commit `.env` files: they are already listed in `.gitignore`.

## Tests

```bash
npm test
```

The tests start a temporary PostgreSQL database and fake versions of VNPay, Gmail and the AI service, so they never touch your data or send real requests. They cover simultaneous seat holds, repeated payment notifications, cancellations and refunds, ticket check-in, and the limits, link checks and privacy rules of the AI assistant.

Check the frontend with:

```bash
npm run lint --prefix frontend
npm run build --prefix frontend
```

## Deployment

The live version runs on Render with a PostgreSQL database on Aiven.

| | Backend (Web Service) | Frontend (Static Site) |
| --- | --- | --- |
| Root directory | `backend` | `frontend` |
| Build command | `npm install && npm run build` | `npm install && npm run build` |
| Start command / publish directory | `npm start` | `dist` |
| Environment variables | The backend table above | `VITE_API_URL=https://YOUR-API/api` |

- `npm start` applies new migrations before the server starts.
- Add the website address to `CORS_ORIGINS` on the backend.
- On the static site, add a rewrite rule from `/*` to `/index.html`, so refreshing a page such as `/showtimes` works.
- Run the seed once with the production `DATABASE_URL` to create the admin account.
- For VNPay, register `https://YOUR-API/api/payments/vnpay/ipn` as the IPN URL.

## API overview

Base URL: `http://localhost:3000/api`. 🔒 login required, 👑 admin only.

| Method | Endpoint | Access | Description |
| --- | --- | --- | --- |
| POST | `/auth/register`, `/auth/register/resend`, `/auth/register/verify` | Public | Sign up with an email code |
| POST | `/auth/login` | Public | Log in (returns a JWT) |
| POST | `/auth/google`, `/auth/google/register`, `/auth/google/link` | Public | Google sign-in |
| POST | `/auth/password-reset`, `/auth/password-reset/resend`, `/auth/password-reset/verify` | Public | Reset a forgotten password |
| GET, PUT | `/auth/me` | 🔒 | Read or update your profile |
| PUT | `/auth/password` | 🔒 | Change password |
| GET | `/movies`, `/movies/:id` | Public | Movies, with filters |
| GET | `/movies/ratings/me` | 🔒 | Your movie ratings |
| PUT | `/movies/:id/rating` | 🔒 | Rate a movie |
| GET | `/showtimes?movieId=&cinemaId=&date=` | Public | List showtimes |
| GET | `/cinemas`, `/cinemas/:cinemaId/rooms`, `/genres`, `/seat-types`, `/foods` | Public | Reference data |
| GET | `/showtimes/:showtimeId/seats` | Public | Seat map with the status of each seat |
| POST | `/showtimes/:showtimeId/seats/lock` | 🔒 | Hold seats for 5 minutes (empty list releases them) |
| POST | `/bookings` | 🔒 | Create an order from the held seats |
| GET | `/bookings/me`, `/bookings/:id` | 🔒 | Your orders, one order (e-ticket) |
| POST | `/bookings/:id/pay` | 🔒 | Get the VNPay payment link |
| POST | `/bookings/:id/cancel`, `/bookings/:id/cancel-paid` | 🔒 | Cancel an unpaid or a paid order |
| GET | `/payments/config` | Public | Whether VNPay is available |
| GET | `/payments/vnpay/ipn`, `/payments/vnpay/return` | Signed | Payment results from VNPay |
| GET | `/chat/config` | Public | AI assistant status and questions left |
| POST | `/chat` | 🔒 | Ask the AI assistant |
| GET | `/bookings` | 👑 | All orders |
| POST | `/bookings/:id/refund` | 👑 | Refund a cancelled order |
| GET, POST | `/check-in/:code` | 👑 | Look up a ticket, confirm check-in |
| GET | `/dashboard` | 👑 | Dashboard statistics |
| POST, PUT, DELETE | `/movies`, `/genres`, `/cinemas`, `/rooms`, `/seat-types`, `/showtimes`, `/foods` | 👑 | Manage data |
| GET | `/admin/genres`, `/admin/cinemas`, `/admin/cinemas/:cinemaId/rooms`, `/admin/foods` | 👑 | Lists including inactive items |
| GET, PUT, DELETE | `/rooms/:roomId/seats`, `/seats/:id` | 👑 | View, change and remove the seats of a room |
| GET, PUT | `/users`, `/users/:id/status` | 👑 | List users, lock or unlock an account |

## Author

[NguyenDacTheDuc](https://github.com/NguyenDacTheDuc)
