import "dotenv/config";
import express from "express";
import { getDatabase } from "./utils/database/connection.js";
import AuthRoutes from "./routes/auth.js";

const app = express();

app.use(express.json());
app.use("/auth", AuthRoutes);

app.get("/health", async (_request, response) => {
  try {
    const database = getDatabase();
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

app.use((error, _request, response, _next) => {
  if (error instanceof SyntaxError && error.status === 400 && "body" in error) {
    return response.status(400).json({ message: "Invalid JSON payload.", success: false });
  }

  console.error("Unhandled server error:", error);
  return response.status(500).json({ message: "Internal server error.", success: false });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Server listening on port ${port}`);
});

export default app;
