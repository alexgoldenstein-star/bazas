import { createClient } from "@supabase/supabase-js";

const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || "";
const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || "";

if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
  console.warn(
    "[supabase] Faltan VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY. El login no va a funcionar hasta configurarlas."
  );
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// URL base para pegarle a los endpoints REST del backend (historial, etc).
// Se deriva de VITE_SERVER_URL (que es ws:// o wss://) reemplazando el protocolo.
export function apiBaseUrl(): string {
  const wsUrl = import.meta.env.VITE_SERVER_URL || "ws://localhost:2567";
  return wsUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:");
}
