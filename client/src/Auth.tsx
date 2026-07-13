import { useState } from "react";
import { supabase } from "./supabase";

export default function Auth() {
  const [mode, setMode] = useState<"signin" | "signup">("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [username, setUsername] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setLoading(true);
    try {
      if (mode === "signup") {
        const { error: signUpError } = await supabase.auth.signUp({
          email,
          password,
          options: { data: { username: username || email.split("@")[0] } },
        });
        if (signUpError) throw signUpError;
        setInfo("Listo. Si tu proyecto pide confirmar el email, revisá tu bandeja de entrada.");
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({ email, password });
        if (signInError) throw signInError;
      }
    } catch (err: any) {
      setError(err?.message || "Algo salió mal.");
    } finally {
      setLoading(false);
    }
  }

  async function handleGoogle() {
    setError(null);
    const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: "google" });
    if (oauthError) setError(oauthError.message);
  }

  return (
    <div className="screen home">
      <h1>La Podrida</h1>
      <p className="subtitle">Iniciá sesión para jugar y guardar tu historial.</p>

      <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        {mode === "signup" && (
          <input
            placeholder="Nombre para mostrar"
            value={username}
            onChange={(e) => setUsername(e.target.value)}
            maxLength={20}
          />
        )}
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Contraseña"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          minLength={6}
          required
        />
        <button className="primary" type="submit" disabled={loading}>
          {mode === "signup" ? "Crear cuenta" : "Entrar"}
        </button>
      </form>

      <div className="divider">o</div>
      <button onClick={handleGoogle}>Continuar con Google</button>

      <button
        onClick={() => setMode(mode === "signup" ? "signin" : "signup")}
        style={{ background: "transparent", textDecoration: "underline" }}
      >
        {mode === "signup" ? "Ya tengo cuenta" : "Crear una cuenta nueva"}
      </button>

      {error && <p className="error">{error}</p>}
      {info && <p className="subtitle">{info}</p>}
    </div>
  );
}
