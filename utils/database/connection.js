import { createPool } from "mysql2/promise";

let pool;

function getDatabase() {
  if (pool) return pool;

  const requiredEnv = ["DB_HOST", "DB_USER", "DB_NAME"];
  const missingEnv = requiredEnv.filter((key) => !process.env[key]);

  if (missingEnv.length > 0) {
    throw new Error(`Missing database configuration: ${missingEnv.join(", ")}`);
  }

  pool = createPool({
    host: process.env.DB_HOST,
    port: Number(process.env.DB_PORT || 3306),
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD || "",
    database: process.env.DB_NAME,
    connectionLimit: Number(process.env.DB_CONNECTION_LIMIT || 5),
  });

  return pool;
}

export { getDatabase };
