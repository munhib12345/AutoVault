# AutoVault

A full-stack car marketplace for Pakistan, built as a practice project.

## Features

- Browse, search and filter cars (brand, city, price, keyword) with sorting
- Car detail pages with seller info, phone and WhatsApp buttons
- User accounts with login, logout and sessions (bcrypt password hashing)
- Sell a car with photo upload, plus edit, delete and My Listings
- Messages between buyers and sellers, with a notification bell
- Saved (favourite) cars
- Admin dashboard: approve or reject listings, manage users
- Security basics: CSRF protection, rate limiting, security headers, input validation
- Automated tests (`npm test`)

## Tech stack

HTML, CSS and vanilla JavaScript on the frontend. Node.js, Express and SQLite (better-sqlite3) on the backend.

## Run it locally

```bash
npm install
npm run dev
```

Then open http://localhost:3000

Optional extras:

```bash
node seed-cars.js                  # adds 8 sample cars (they appear in the Live list)
node make-admin.js you@email.com   # makes a registered account an admin
npm test                           # run the tests (the server must be running)
```

Note: the app needs Node.js 22 or newer.