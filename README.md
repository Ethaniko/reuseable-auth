# Reuseable-auth

Simple authentication API built with Express 5, MySQL (`mysql2`), `bcryptjs`, and JWT. I made this to drop into future Node.js projects instead of rewriting register/login/reset flows every time.

## What's included

- User registration with bcrypt password hashing (cost 10)
- Email verification using one-time SHA-256 hashed tokens (24h expiry)
- Login returning HS256 JWT access tokens (`1h` expiry)
- Forgot/reset password flow with transactional token rotation (1h expiry)
- `verifyToken` middleware for protecting routes
- `/health` endpoint that checks the MySQL connection

## Stack

- Node.js `>=20.12.0` (ES Modules)
- Express 5
- MySQL (`mysql2/promise`)
- `bcryptjs`
- `jsonwebtoken`

## Setup

1. Install dependencies:

```bash
git clone https://github.com/Ethaniko/Reuseable-auth.git
cd Reuseable-auth
npm install
```

2. Create your `.env` file from `.env.example`:

```bash
cp .env.example .env
```

On PowerShell:

```powershell
Copy-Item .env.example .env
```

Generate a `JWT_SECRET`:

```bash
node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"
```

Fill in the database values in `.env`. The defaults expect a local MySQL database named `authkit`.

| Variable | Default | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | |
| `PORT` | `3000` | |
| `JWT_SECRET` | — | Required for signing/verifying JWTs |
| `DB_HOST` | `localhost` | Required |
| `DB_PORT` | `3306` | |
| `DB_USER` | `root` | Required |
| `DB_PASSWORD` | `""` | |
| `DB_NAME` | `authkit` | Required |
| `DB_CONNECTION_LIMIT` | `5` | Pool size |

3. Load the schema into MySQL:

```bash
mysql -u root -p < schema.sql
```

This creates the `authkit` database and the `users`, `email_verifications`, `password_resets`, and `refresh_tokens` tables.

4. Run the server:

```bash
npm run dev    # nodemon
npm start      # node
```

## Endpoints

All endpoints use JSON.

| Method | Path | What it does |
| --- | --- | --- |
| `GET` | `/health` | Checks server and DB connection (`200` or `503`) |
| `POST` | `/auth/register` | Creates a user and logs a verification code to the console |
| `POST` | `/auth/verify-email` | Verifies an account with the 64-char hex code |
| `POST` | `/auth/login` | Returns a JWT (`1h`) for active, verified users |
| `POST` | `/auth/forgot-password` | Logs a reset code to the console for active, verified users |
| `POST` | `/auth/reset-password` | Updates the password using a valid reset code |

### Examples

Register:

```json
POST /auth/register
{
  "name": "Jane Doe",
  "email": "jane@example.com",
  "password": "strongpassword123"
}
```

Verify email (grab the code from your server console):

```json
POST /auth/verify-email
{
  "code": "<64-char-hex-code>"
}
```

Login:

```json
POST /auth/login
{
  "email": "jane@example.com",
  "password": "strongpassword123"
}
```

Forgot password:

```json
POST /auth/forgot-password
{
  "email": "jane@example.com"
}
```

Always returns `200` for valid email formats so it doesn't leak whether an account exists.

Reset password:

```json
POST /auth/reset-password
{
  "code": "<64-char-hex-code>",
  "password": "newstrongpassword123"
}
```

## Protecting routes

Use `middleware/verifyToken.js` on any route that needs auth:

```js
import express from "express";
import verifyToken from "./middleware/verifyToken.js";

const router = express.Router();

router.get("/profile", verifyToken, (req, res) => {
  res.json({ success: true, userId: req.user.userId });
});

export default router;
```

Pass the token in the header as `Authorization: Bearer <token>`. If the token is missing, invalid, or expired, it returns `401`.

## Project structure

```text
├── middleware/verifyToken.js
├── routes/auth.js
├── utils/database/connection.js
├── .env.example
├── index.js
├── package.json
└── schema.sql
```

## Good to know

- Verification and reset codes are printed to the server console right now. Hook up an email provider (Resend, Nodemailer, SES, etc.) before using this in production.
- The `refresh_tokens` table is in `schema.sql`, but refresh/logout endpoints aren't wired up yet.
- There's no rate limiting yet, so add something like `express-rate-limit` before deploying publicly.

## License

ISC (see `package.json`).
