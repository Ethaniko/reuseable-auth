import express from "express";
import { getDatabase } from "./utils/database/connection.js";
import dotenv from "dotenv";
dotenv.config();
import AuthRoutes from "./routes/auth.js";
const database = getDatabase();
const app = express();

app.use(express.json());
app.use("/auth", AuthRoutes);

app.get("/health", async (_request, response) => {
  try {
    await database.query("SELECT 1");
    response.status(200).json({ status: "ok", database: "connected" });
  } catch (error) {
    console.error("Error occurred while checking database health:", error);
    response.status(503).json({ status: "error", database: "unavailable" });
  }
});

app.use((_request, response) => {
  response.status(404).json({ error: "Not found" });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

export default app;
