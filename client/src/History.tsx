import { useEffect, useState } from "react";
import { apiBaseUrl, supabase } from "./supabase";

interface HistoryGame {
  gameId: string;
  roomCode: string;
  playedAt: string;
  totalRounds: number;
  players: { username: string; totalScore: number; position: number; isWinner: boolean }[];
}
interface WinCount {
  username: string;
  wins: number;
  gamesPlayed: number;
}

export default function History({ onClose }: { onClose: () => void }) {
  const [games, setGames] = useState<HistoryGame[]>([]);
  const [winCounts, setWinCounts] = useState<WinCount[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const res = await fetch(`${apiBaseUrl()}/api/history`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!res.ok) throw new Error((await res.json())?.message || "No se pudo cargar el historial.");
        const json = await res.json();
        setGames(json.games);
        setWinCounts(json.winCounts);
      } catch (err: any) {
        setError(err?.message || "Error cargando el historial.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  return (
    <div className="screen">
      <header>
        <h2>Historial</h2>
        <button onClick={onClose}>Volver</button>
      </header>

      {loading && <p>Cargando...</p>}
      {error && <p className="error">{error}</p>}

      {!loading && !error && (
        <>
          <div className="panel">
            <h3>Victorias por amigo</h3>
            {winCounts.length === 0 && <p>Todavía no jugaste ninguna partida completa.</p>}
            <table>
              <thead><tr><th>Jugador</th><th>Victorias</th><th>Partidas</th></tr></thead>
              <tbody>
                {winCounts.map((w) => (
                  <tr key={w.username}>
                    <td>{w.username}</td>
                    <td>{w.wins}</td>
                    <td>{w.gamesPlayed}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="panel">
            <h3>Últimas partidas</h3>
            {games.map((g) => (
              <div key={g.gameId} style={{ marginBottom: 12 }}>
                <p style={{ opacity: 0.8, fontSize: "0.8rem" }}>
                  {new Date(g.playedAt).toLocaleString()} · {g.totalRounds} rondas
                </p>
                <table>
                  <tbody>
                    {g.players.map((p) => (
                      <tr key={p.username}>
                        <td>{p.isWinner ? "🏆" : ""} {p.username}</td>
                        <td>{p.totalScore} pts</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
