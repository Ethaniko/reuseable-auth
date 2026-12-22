import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "node:crypto";
import { getDatabase } from "../utils/database/connection.js";

const router = express.Router();

router.post("/register", async (request, response) => {
  const submittedName = request.body?.name;
  const submittedEmail = request.body?.email;
  const password = request.body?.password;

  if (typeof submittedName !== "string" || !submittedName.trim() || typeof submittedEmail !== "string" || !submittedEmail.trim() || typeof password !== "string" || password.length < 8) {
    return response.status(400).json({ message: "Enter a name, valid email, and password with at least 8 characters.", success: false });
  }

  const name = submittedName.trim();
  const email = submittedEmail.trim().toLowerCase();
  if (name.length > 100) {
    return response.status(400).json({ message: "Name must be 100 characters or fewer.", success: false });
  }
  if (email.length > 255 || !/^\S+@\S+\.\S+$/.test(email)) {
    return response.status(400).json({ message: "Enter a valid email address.", success: false });
  }

  try {
    const database = getDatabase();
    const hashedPassword = await bcrypt.hash(password, 10);
    const verificationCode = randomBytes(32).toString("hex");
    const codeHash = createHash("sha256").update(verificationCode).digest("hex");
    const connection = await database.getConnection();
    let userId;

    try {
      await connection.beginTransaction();
      const [result] = await connection.execute("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", [name, email, hashedPassword]);
      userId = result.insertId;
      await connection.execute("INSERT INTO email_verifications (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 24 HOUR))", [userId, codeHash]);
      await connection.commit();
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }

    console.log(`Email verification code for ${email}: ${verificationCode}`);

    return response.status(201).json({
      message: "Account created. Use the verification code printed in the server console.",
      success: true,
      user: { id: userId, name, email },
    });
  } catch (error) {
    if (error.code === "ER_DUP_ENTRY") {
      return response.status(409).json({ message: "An account with this email already exists.", success: false });
    }

    console.error("Registration failed:", error);
    return response.status(500).json({ message: "Unable to register right now.", success: false });
  }
});

router.post("/forgot-password", async (request, response) => {
  const submittedEmail = request.body?.email;

  if (typeof submittedEmail !== "string") {
    return response.status(400).json({ message: "Enter a valid email address.", success: false });
  }

  const email = submittedEmail.trim().toLowerCase();
  if (email.length > 255 || !/^\S+@\S+\.\S+$/.test(email)) {
    return response.status(400).json({ message: "Enter a valid email address.", success: false });
  }

  let connection;
  try {
    const database = getDatabase();
    const [users] = await database.execute("SELECT id FROM users WHERE email = ? AND email_verified = TRUE AND is_active = TRUE LIMIT 1", [email]);
    const user = users[0];

    if (user) {
      const resetCode = randomBytes(32).toString("hex");
      const codeHash = createHash("sha256").update(resetCode).digest("hex");
      connection = await database.getConnection();
      await connection.beginTransaction();
      await connection.execute("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE user_id = ? AND used_at IS NULL", [user.id]);
      await connection.execute("INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL 1 HOUR))", [user.id, codeHash]);
      await connection.commit();
      console.log(`Password reset code for ${email}: ${resetCode}`);
    }

    return response.status(200).json({ message: "If an active verified account exists, a reset code has been printed in the server console.", success: true });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Password reset request failed:", error);
    return response.status(500).json({ message: "Unable to process the request right now.", success: false });
  } finally {
    connection?.release();
  }
});

router.post("/reset-password", async (request, response) => {
  const resetCode = request.body?.code;
  const newPassword = request.body?.password;

  if (typeof resetCode !== "string" || !/^[a-f\d]{64}$/i.test(resetCode) || typeof newPassword !== "string" || newPassword.length < 8) {
    return response.status(400).json({ message: "Enter a valid reset code and a password with at least 8 characters.", success: false });
  }

  let connection;
  try {
    const database = getDatabase();
    const codeHash = createHash("sha256").update(resetCode.toLowerCase()).digest("hex");
    const hashedPassword = await bcrypt.hash(newPassword, 10);
    connection = await database.getConnection();
    await connection.beginTransaction();
    const [resets] = await connection.execute("SELECT id, user_id FROM password_resets WHERE token_hash = ? AND used_at IS NULL AND expires_at > UTC_TIMESTAMP() LIMIT 1 FOR UPDATE", [codeHash]);

    if (resets.length === 0) {
      await connection.rollback();
      return response.status(400).json({ message: "Reset code is invalid, expired, or already used.", success: false });
    }

    await connection.execute("UPDATE users SET password = ? WHERE id = ?", [hashedPassword, resets[0].user_id]);
    await connection.execute("UPDATE password_resets SET used_at = UTC_TIMESTAMP() WHERE id = ?", [resets[0].id]);
    await connection.commit();
    return response.status(200).json({ message: "Password reset successfully.", success: true });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error("Password reset failed:", error);
    return response.status(500).json({ message: "Unable to reset password right now.", success: false });
  } finally {
    connection?.release();
  }
});

router.post("/verify-email", async (request, response) => {
  const code = request.body?.code;

  if (typeof code !== "string" || !/^[a-f\d]{64}$/i.test(code)) {
    return response.status(400).json({ message: "Enter a valid verification code.", success: false });
  }

  try {
    const database = getDatabase();
    const codeHash = createHash("sha256").update(code.toLowerCase()).digest("hex");
    const [result] = await database.execute("UPDATE users AS u JOIN email_verifications AS ev ON ev.user_id = u.id SET u.email_verified = TRUE, ev.verified_at = UTC_TIMESTAMP() WHERE ev.token_hash = ? AND ev.verified_at IS NULL AND ev.expires_at > UTC_TIMESTAMP() AND u.email_verified = FALSE", [codeHash]);

    if (result.affectedRows === 0) {
      return response.status(400).json({ message: "Verification code is invalid, expired, or already used.", success: false });
    }

    return response.status(200).json({ message: "Email verified successfully.", success: true });
  } catch (error) {
    console.error("Email verification failed:", error);
    return response.status(500).json({ message: "Unable to verify email right now.", success: false });
  }
});

router.post("/login", async (request, response) => {
  const submittedEmail = request.body?.email;
  const password = request.body?.password;

  if (typeof submittedEmail !== "string" || !submittedEmail.trim() || typeof password !== "string" || !password) {
    return response.status(400).json({ message: "Invalid email or password.", success: false });
  }

  try {
    const database = getDatabase();
    const email = submittedEmail.trim().toLowerCase();
    const [users] = await database.execute("SELECT id, name, email, password, role, email_verified, is_active FROM users WHERE email = ? LIMIT 1", [email]);
    const user = users[0];
    const passwordIsCorrect = user ? await bcrypt.compare(password, user.password) : false;

    if (!passwordIsCorrect || !user.is_active) {
      return response.status(401).json({ message: "Invalid email or password.", success: false });
    }

    if (!user.email_verified) {
      return response.status(403).json({ message: "Verify your email before logging in.", success: false });
    }

    if (!process.env.JWT_SECRET) {
      throw new Error("JWT_SECRET is not configured.");
    }

    const token = jwt.sign({ userId: user.id }, process.env.JWT_SECRET, { expiresIn: "1h", algorithm: "HS256" });
    await database.execute("UPDATE users SET last_login = CURRENT_TIMESTAMP, last_ip = ? WHERE id = ?", [request.ip || null, user.id]);
    return response.status(200).json({
      message: "Login successful.",
      success: true,
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, emailVerified: Boolean(user.email_verified) },
    });
  } catch (error) {
    console.error("Login failed:", error);
    return response.status(500).json({ message: "Unable to log in right now.", success: false });
  }
});

export default router;
