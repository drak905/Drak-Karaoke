import { createApp, log } from "./app";
import { pool, testConnection } from "./db";

(async () => {
  try {
    const dbConnected = await testConnection();
    if (!dbConnected) {
      console.error("Failed to connect to database. Server will start but database operations may fail.");
    }

    const { httpServer } = await createApp({ serveClient: true });

    const port = parseInt(process.env.PORT || "5000", 10);
    httpServer.listen(
      {
        port,
        host: "0.0.0.0",
        ...(process.platform === "linux" ? { reusePort: true } : {}),
      },
      () => {
        log(`serving on port ${port}`);
      },
    );

    const shutdown = (signal: string) => {
      log(`received ${signal}, shutting down gracefully`);
      httpServer.close(async () => {
        await pool.end().catch(() => {});
        process.exit(0);
      });
      setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on("SIGTERM", () => shutdown("SIGTERM"));
    process.on("SIGINT", () => shutdown("SIGINT"));
  } catch (error) {
    console.error("Failed to start server:", error);
    process.exit(1);
  }
})();
