import { useEffect, useMemo, useState } from "react";
import type { Room } from "colyseus.js";
import type { Session } from "@supabase/supabase-js";
import { client } from "./colyseus";
import { supabase } from "./supabase";
import type { Card, PublicState, Suit } from "../../shared/types";
import Auth from "./Auth";
import History from "./History";

const SUIT_LABEL: Record<Suit, string> = {
  oros: "Oros",
  copas: "Copas",
  espadas: "Espadas",
  bastos: "Bastos",
};
const SUIT_ICON: Record<Suit, string> = {
  oros: "🟡",
  copas: "🍷",
  espadas: "⚔️",
  bastos: "🌳",
};
function rankLabel(rank: number): string {
  if (rank === 1) return "A";
  if (rank === 10) return "Sota";
  if (rank === 11) return "Caballo";
  if (rank === 12) return "Rey";
  return String(rank);
}
function cardKey(c: Card) {
  return `${c.suit}-${c.rank}`;
}

function CardView({ card, onClick, disabled }: { card: Card; onClick?: () => void; disabled?: boolean }) {
  return (
    <button className="card" onClick={onClick} disabled={disabled}>
      <span className="card-rank">{rankLabel(card.rank)}</span>
      <span className="card-suit">{SUIT_ICON[card.suit]}</span>
    </button>
  );
}

export default function App() {
  const [session, setSession] = useState<Session | null>(null);
  const [authChecked, setAuthChecked] = useState(false);
  const [view, setView] = useState<"lobby" | "history">("lobby");

  const [roomCodeInput, setRoomCodeInput] = useState("");
  const [room, setRoom] = useState<Room | null>(null);
  const [state, setState] = useState<PublicState | null>(null);
  const [hand, setHand] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [bidValue, setBidValue] = useState(0);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setAuthChecked(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_event, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  const username = useMemo(() => {
    if (!session) return "";
    return (session.user.user_metadata?.username as string) || session.user.email?.split("@")[0] || "Jugador";
  }, [session]);

  useEffect(() => {
    if (!room) return;
    const onState = (s: PublicState) => setState(s);
    const onHand = (h: Card[]) => setHand(h);
    const onError = (e: { message: string }) => {
      setError(e.message);
      setTimeout(() => setError(null), 3000);
    };
    room.onMessage("state", onState);
    room.onMessage("hand", onHand);
    room.onMessage("error", onError);
    return () => {
      room.removeAllListeners();
    };
  }, [room]);

  // el id "de verdad" del jugador es el userId de Supabase, que el server
  // devuelve como state.players[].id. Lo comparamos contra session.user.id
  // en vez de room.sessionId (que cambia si hay reconexion).
  const myUserId = session?.user.id ?? null;
  const isHost = state && myUserId === state.hostId;
  const isMyTurn = state && myUserId === state.turnPlayerId;

  async function createRoom() {
    try {
      const token = session?.access_token;
      const r = await client.create("podrida", { name: username, token });
      setRoom(r);
    } catch (e: any) {
      setError(e?.message || "No se pudo crear la sala.");
    }
  }

  async function joinRoom() {
    try {
      const token = session?.access_token;
      const r = await client.joinById(roomCodeInput.trim(), { name: username, token });
      setRoom(r);
    } catch (e: any) {
      setError(e?.message || "No se encontro la sala.");
    }
  }

  function startGame() {
    room?.send("start-game");
  }

  function sendBid() {
    room?.send("bid", { value: bidValue });
  }

  function playCard(card: Card) {
    room?.send("play-card", { card });
  }

  function nextRound() {
    room?.send("next-round");
  }

  const sortedHand = useMemo(() => {
    return [...hand].sort((a, b) => {
      if (a.suit !== b.suit) return a.suit.localeCompare(b.suit);
      return a.rank - b.rank;
    });
  }, [hand]);

  if (!authChecked) {
    return <div className="screen">Cargando...</div>;
  }

  if (!session) {
    return <Auth />;
  }

  if (!room) {
    if (view === "history") {
      return <History onClose={() => setView("lobby")} />;
    }
    return (
      <div className="screen home">
        <h1>La Podrida</h1>
        <p className="subtitle">Hola, {username} 👋</p>
        <button className="primary" onClick={createRoom}>
          Crear sala
        </button>
        <div className="divider">o</div>
        <input
          placeholder="Código de sala"
          value={roomCodeInput}
          onChange={(e) => setRoomCodeInput(e.target.value)}
        />
        <button onClick={joinRoom} disabled={!roomCodeInput}>
          Unirme
        </button>
        <div className="divider" />
        <button onClick={() => setView("history")}>Ver historial</button>
        <button onClick={() => supabase.auth.signOut()} style={{ background: "transparent", textDecoration: "underline" }}>
          Cerrar sesión
        </button>
        {error && <p className="error">{error}</p>}
      </div>
    );
  }

  if (!state) {
    return <div className="screen">Conectando...</div>;
  }

  return (
    <div className="screen game">
      {error && <p className="error toast">{error}</p>}

      <header>
        <h2>Sala: {state.roomCode}</h2>
        <span className="phase-pill">{state.phase}</span>
      </header>

      <section className="players">
        {state.players.map((p) => (
          <div
            key={p.id}
            className={
              "player-chip" +
              (p.id === state.turnPlayerId ? " turn" : "") +
              (!p.connected ? " disconnected" : "")
            }
          >
            <div className="player-name">
              {p.name} {p.id === state.hostId ? "👑" : ""}
            </div>
            <div className="player-meta">
              Bazas: {p.tricksWon}
              {p.bid !== null ? ` / Apostó: ${p.bid}` : ""} · Puntos: {p.totalScore}
            </div>
          </div>
        ))}
      </section>

      {state.phase === "lobby" && (
        <div className="panel">
          <p>Compartí el código <strong>{state.roomCode}</strong> con tus amigos.</p>
          <p>Jugadores: {state.players.length} / {state.maxPlayers} (mínimo {state.minPlayers})</p>
          {isHost ? (
            <button className="primary" onClick={startGame} disabled={state.players.length < state.minPlayers}>
              Iniciar partida
            </button>
          ) : (
            <p>Esperando a que el anfitrión inicie la partida...</p>
          )}
        </div>
      )}

      {state.phase !== "lobby" && (
        <div className="panel">
          <p>
            Ronda {state.round} / {state.totalRounds} · Mano de {state.handSize} cartas
          </p>

          {state.phase === "bidding" && (
            <div className="bidding">
              {isMyTurn ? (
                <div>
                  <p>¿Cuántas bazas apostás?</p>
                  <input
                    type="number"
                    min={0}
                    max={state.handSize}
                    value={bidValue}
                    onChange={(e) => setBidValue(Number(e.target.value))}
                  />
                  <button className="primary" onClick={sendBid}>
                    Confirmar apuesta
                  </button>
                </div>
              ) : (
                <p>Esperando la apuesta de {state.players.find((p) => p.id === state.turnPlayerId)?.name}...</p>
              )}
            </div>
          )}

          {(state.phase === "playing" || state.phase === "round_scoring") && (
            <div className="trick-area">
              <p>Palo pedido: {state.leadSuit ? `${SUIT_ICON[state.leadSuit]} ${SUIT_LABEL[state.leadSuit]}` : "-"}</p>
              <div className="trick-cards">
                {state.currentTrick.map((t) => (
                  <div key={t.playerId} className="trick-play">
                    <CardView card={t.card} />
                    <span>{state.players.find((p) => p.id === t.playerId)?.name}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {state.phase === "round_scoring" && (
            <div className="round-summary">
              <h3>Puntaje de la ronda</h3>
              <table>
                <thead>
                  <tr><th>Jugador</th><th>Apostó</th><th>Ganó</th><th>Puntos</th></tr>
                </thead>
                <tbody>
                  {state.scoreHistory
                    .filter((s) => s.round === state.round)
                    .map((s) => (
                      <tr key={s.playerId}>
                        <td>{state.players.find((p) => p.id === s.playerId)?.name}</td>
                        <td>{s.bid}</td>
                        <td>{s.tricksWon}</td>
                        <td>{s.points}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
              {isHost && (
                <button className="primary" onClick={nextRound}>
                  Siguiente ronda
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {state.phase === "game_end" && (
        <div className="panel">
          <h3>Fin de la partida 🎉</h3>
          <table>
            <thead><tr><th>Jugador</th><th>Puntos totales</th></tr></thead>
            <tbody>
              {[...state.players]
                .sort((a, b) => b.totalScore - a.totalScore)
                .map((p) => (
                  <tr key={p.id}><td>{p.name}</td><td>{p.totalScore}</td></tr>
                ))}
            </tbody>
          </table>
          <button className="primary" onClick={() => { setRoom(null); setState(null); }}>
            Volver al inicio
          </button>
        </div>
      )}

      {state.phase === "playing" && (
        <div className="hand">
          {sortedHand.map((c) => (
            <CardView
              key={cardKey(c)}
              card={c}
              disabled={!isMyTurn}
              onClick={() => playCard(c)}
            />
          ))}
        </div>
      )}
    </div>
  );
}
