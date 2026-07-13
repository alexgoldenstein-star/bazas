import express from "express";
import cors from "cors";
import { createServer } from "http";
import { Server } from "colyseus";
import { WebSocketTransport } from "@colyseus/ws-transport";
import { PodridaRoom } from "./PodridaRoom";
import { verifySupabaseToken } from "./auth";
import { getHistoryForUser, getWinCountsForUser } from "./db";

const app = express();
app.use(cors());
app.use(express.json());
app.get("/healthz", (_req, res) => res.json({ ok: true }));

app.get("/api/history", async (req, res) => {
  try {
    const authHeader = req.headers.authorization || "";
    const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7) : undefined;
    const user = verifySupabaseToken(token);
    const [games, winCounts] = await Promise.all([
      getHistoryForUser(user.userId),
      getWinCountsForUser(user.userId),
    ]);
    res.json({ games, winCounts });
  } catch (err: any) {
    res.status(401).json({ message: err?.message || "No autorizado." });
  }
});

const httpServer = createServer(app);
const gameServer = new Server({
  transport: new WebSocketTransport({ server: httpServer }),
});

gameServer.define("podrida", PodridaRoom);

const port = Number(process.env.PORT) || 2567;
httpServer.listen(port, () => {
  console.log(`[server] La Podrida escuchando en :${port}`);
});
