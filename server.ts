import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

async function startServer() {
  const app = express();
  const PORT = 3000;

  // Middleware for parsing requests JSON
  app.use(express.json());

  // API custom routes
  app.get("/api/health", (req, res) => {
    res.json({ 
      status: "ok", 
      message: "Newspaper Layout Pagination & Dummy Planner Server", 
      version: "1.2.9" 
    });
  });

  // Serve static dist in production, otherwise Vite dev middleware
  if (process.env.NODE_ENV === "production" || process.env.SANDBOX_PROD === "true") {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`[Full-Stack Core] Server running on port ${PORT}`);
  });
}

startServer();
// Export default for type stripping compilation safety
export default {};
