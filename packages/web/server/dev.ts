/**
 * One local process for development: the API under /api, and Vite for the React app.
 * Listens on 127.0.0.1 only, since it serves case files.
 */
import { createServer } from "node:http";
import { resolve } from "node:path";
import { getRequestListener } from "@hono/node-server";
import { createServer as createVite } from "vite";
import { app } from "./api.ts";

const root = resolve(import.meta.dirname, "..");
const port = Number(process.env.PORT ?? 5180);

const server = createServer();
const vite = await createVite({
  root,
  configFile: resolve(root, "vite.config.ts"),
  appType: "spa",
  server: { middlewareMode: true, hmr: { server } },
});
const api = getRequestListener(app.fetch);

server.on("request", (req, res) => {
  if (req.url?.startsWith("/api/")) void api(req, res);
  else vite.middlewares(req, res);
});
server.listen(port, "127.0.0.1", () => console.log(`Expunction AI: http://localhost:${port}`));
