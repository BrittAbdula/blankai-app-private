import { imageCheck } from "./imageCheck";
import { imageCheckPath } from "../shared/openaiImage";
import express from "express";
import { createServer } from "http";
import path from "path";
import { fileURLToPath } from "url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer() {
  const app = express();
  const server = createServer(app);
  app.post(imageCheckPath, imageCheck);

  // Serve static files from dist/public in production
  const staticPath =
    process.env.NODE_ENV === "production"
      ? path.resolve(__dirname, "public")
      : path.resolve(__dirname, "..", "dist", "public");

  // Prerendered routes are stored as /route.html; serve them for /route,
  // mirroring Cloudflare Pages behaviour.
  app.use(express.static(staticPath, { extensions: ["html"] }));

  // Unknown routes get the prerendered 404 page with a real 404 status.
  app.get("*", (_req, res) => {
    res.status(404).sendFile(path.join(staticPath, "404.html"));
  });

  const port = process.env.PORT || 3000;

  server.listen(port, () => {
    console.log(`Server running on http://localhost:${port}/`);
  });
}

startServer().catch(console.error);
