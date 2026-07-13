import { Client } from "colyseus.js";

// En dev pega directo al server local. En prod, Vercel inyecta
// VITE_SERVER_URL con la URL wss:// del backend desplegado (Fly.io/Railway).
const SERVER_URL = import.meta.env.VITE_SERVER_URL || "ws://localhost:2567";

export const client = new Client(SERVER_URL);
