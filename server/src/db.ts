// Capa de persistencia. Si no hay DATABASE_URL configurada (dev local sin
// Supabase todavia), todas las funciones son no-op para no romper el resto
// del juego: la persistencia es "best effort", nunca bloquea una partida.
import { Pool } from "pg";

const DATABASE_URL = process.env.DATABASE_URL || "";

export const dbEnabled = Boolean(DATABASE_URL);

const pool = dbEnabled
  ? new Pool({
      connectionString: DATABASE_URL,
      ssl: { rejectUnauthorized: false }, // Supabase requiere SSL
    })
  : null;

if (dbEnabled) {
  pool!.on("error", (err) => console.error("[db] error inesperado en el pool:", err));
} else {
  console.warn("[db] DATABASE_URL no configurada: el historial no se va a guardar.");
}

export async function upsertProfile(userId: string, username: string): Promise<void> {
  if (!pool) return;
  await pool.query(
    `insert into public.profiles (id, username)
     values ($1, $2)
     on conflict (id) do update set username = excluded.username`,
    [userId, username]
  );
}

export interface FinishedPlayer {
  userId: string;
  username: string;
  totalScore: number;
}

export async function persistGameResults(
  roomCode: string,
  totalRounds: number,
  players: FinishedPlayer[]
): Promise<void> {
  if (!pool) return;
  const ranked = [...players].sort((a, b) => b.totalScore - a.totalScore);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const gameRes = await client.query(
      `insert into public.games (room_code, total_rounds) values ($1, $2) returning id`,
      [roomCode, totalRounds]
    );
    const gameId = gameRes.rows[0].id;

    for (let i = 0; i < ranked.length; i++) {
      const p = ranked[i];
      await client.query(
        `insert into public.game_players (game_id, user_id, username, total_score, position, is_winner)
         values ($1, $2, $3, $4, $5, $6)`,
        [gameId, p.userId, p.username, p.totalScore, i + 1, i === 0]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    console.error("[db] no se pudo guardar el historial de la partida:", err);
  } finally {
    client.release();
  }
}

export interface HistoryGame {
  gameId: string;
  roomCode: string;
  playedAt: string;
  totalRounds: number;
  players: { username: string; totalScore: number; position: number; isWinner: boolean }[];
}

export async function getHistoryForUser(userId: string, limit = 20): Promise<HistoryGame[]> {
  if (!pool) return [];
  const res = await pool.query(
    `select g.id as game_id, g.room_code, g.played_at, g.total_rounds
     from public.games g
     where g.id in (select game_id from public.game_players where user_id = $1)
     order by g.played_at desc
     limit $2`,
    [userId, limit]
  );

  const games: HistoryGame[] = [];
  for (const row of res.rows) {
    const playersRes = await pool.query(
      `select username, total_score, position, is_winner
       from public.game_players
       where game_id = $1
       order by position asc`,
      [row.game_id]
    );
    games.push({
      gameId: row.game_id,
      roomCode: row.room_code,
      playedAt: row.played_at,
      totalRounds: row.total_rounds,
      players: playersRes.rows.map((p) => ({
        username: p.username,
        totalScore: p.total_score,
        position: p.position,
        isWinner: p.is_winner,
      })),
    });
  }
  return games;
}

export interface WinCount {
  username: string;
  wins: number;
  gamesPlayed: number;
}

export async function getWinCountsForUser(userId: string): Promise<WinCount[]> {
  if (!pool) return [];
  const res = await pool.query(
    `select gp.username,
            sum(case when gp.is_winner then 1 else 0 end) as wins,
            count(*) as games_played
     from public.game_players gp
     where gp.game_id in (select game_id from public.game_players where user_id = $1)
     group by gp.username
     order by wins desc`,
    [userId]
  );
  return res.rows.map((r) => ({
    username: r.username,
    wins: Number(r.wins),
    gamesPlayed: Number(r.games_played),
  }));
}
