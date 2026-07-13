// Simulacion headless: conecta N bots via colyseus.js contra un server
// corriendo en localhost, juegan una partida completa con jugadas
// aleatorias-pero-validas, y se verifica que el flujo (reparto, apuestas,
// bazas, puntaje, avance de rondas) sea consistente de punta a punta.
//
// Usa tokens de test (ver server/src/auth.ts): solo funcionan si el server
// NO tiene SUPABASE_JWT_SECRET configurada, asi que esto no corre contra
// produccion, solo contra un server local sin Supabase todavia.
//
// Uso: SERVER_URL=ws://localhost:2567 NUM_BOTS=4 npx tsx test/simulate.ts

import { Client, Room } from "colyseus.js";
import type { Card, PublicState } from "../shared/types";
import { canPlayCard, DEFAULT_RULES, computeHandSizeSequence, scoreRound } from "../shared/rules";

const SERVER_URL = process.env.SERVER_URL || "ws://localhost:2567";
const NUM_BOTS = Number(process.env.NUM_BOTS || 4);

interface BotCtx {
  index: number;
  userId: string;
  room: Room;
  hand: Card[];
  isHost: boolean;
  lastHandledScoringRound: number;
}

function randomValidCard(hand: Card[], leadSuit: Card["suit"] | null): Card {
  const playable = hand.filter((c) => canPlayCard(hand, c, leadSuit, DEFAULT_RULES));
  if (playable.length === 0) {
    throw new Error("No hay carta jugable - bug en canPlayCard o en la mano.");
  }
  return playable[Math.floor(Math.random() * playable.length)];
}

async function main() {
  console.log(`[sim] conectando ${NUM_BOTS} bots a ${SERVER_URL}`);

  const bots: BotCtx[] = [];
  let resolveGameEnd!: (s: PublicState) => void;
  let resolved = false;

  function attachHandlers(bot: BotCtx) {
    bot.room.onMessage("hand", (h: Card[]) => {
      bot.hand = h;
    });

    bot.room.onMessage("error", (e: any) => {
      console.error(`[sim][bot ${bot.index}] ERROR del server:`, e?.message);
    });

    bot.room.onMessage("state", (s: PublicState) => {
      // Importante: turnPlayerId/hostId son el userId (Supabase), NO el
      // sessionId de colyseus.js - por eso comparamos contra bot.userId.
      if (s.phase === "bidding" && s.turnPlayerId === bot.userId) {
        const bid = Math.floor(Math.random() * (s.handSize + 1));
        bot.room.send("bid", { value: bid });
      }

      if (s.phase === "playing" && s.turnPlayerId === bot.userId) {
        const card = randomValidCard(bot.hand, s.leadSuit);
        bot.room.send("play-card", { card });
      }

      if (s.phase === "round_scoring" && bot.isHost && bot.lastHandledScoringRound !== s.round) {
        bot.lastHandledScoringRound = s.round;
        setTimeout(() => bot.room.send("next-round"), 10);
      }

      if (s.phase === "game_end" && !resolved) {
        resolved = true;
        resolveGameEnd(s);
      }
    });
  }

  const runId = Date.now();
  const uidFor = (i: number) => `bot-${i}-${runId}`;

  const uid0 = uidFor(0);
  const client = new Client(SERVER_URL);
  const first = await client.create<any>("podrida", { name: "Bot-0", token: `test:${uid0}:bot0@test.local` });
  const roomId = first.roomId;
  console.log(`[sim] sala creada: ${roomId}`);
  const bot0: BotCtx = { index: 0, userId: uid0, room: first, hand: [], isHost: true, lastHandledScoringRound: 0 };
  attachHandlers(bot0);
  bots.push(bot0);

  for (let i = 1; i < NUM_BOTS; i++) {
    const uid = uidFor(i);
    const c = new Client(SERVER_URL);
    const room = await c.joinById<any>(roomId, { name: `Bot-${i}`, token: `test:${uid}:bot${i}@test.local` });
    const bot: BotCtx = { index: i, userId: uid, room, hand: [], isHost: false, lastHandledScoringRound: 0 };
    attachHandlers(bot);
    bots.push(bot);
  }

  console.log(`[sim] ${bots.length} bots conectados, arrancando partida...`);

  const finalState = await new Promise<PublicState>((resolve, reject) => {
    resolveGameEnd = resolve;
    setTimeout(() => {
      if (!resolved) reject(new Error("Timeout: la partida no llego a game_end en 30s"));
    }, 30000);
    // el script ya sabe que todos los bots estan conectados: el host arranca directo.
    setTimeout(() => bot0.room.send("start-game"), 100);
  });

  console.log(`[sim] partida terminada. Rondas jugadas: ${finalState.totalRounds}`);

  // ---- verificaciones ----
  const expectedRounds = computeHandSizeSequence(NUM_BOTS).length;
  if (finalState.totalRounds !== expectedRounds) {
    throw new Error(`Cantidad de rondas incorrecta: esperaba ${expectedRounds}, obtuve ${finalState.totalRounds}`);
  }

  for (const player of finalState.players) {
    const entries = finalState.scoreHistory.filter((e) => e.playerId === player.id);
    if (entries.length !== finalState.totalRounds) {
      throw new Error(`Jugador ${player.name}: faltan entradas de puntaje (${entries.length}/${finalState.totalRounds})`);
    }
    const recomputedTotal = entries.reduce((sum, e) => sum + scoreRound(e.bid, e.tricksWon, DEFAULT_RULES), 0);
    if (recomputedTotal !== player.totalScore) {
      throw new Error(
        `Jugador ${player.name}: puntaje inconsistente. Servidor=${player.totalScore}, recalculado=${recomputedTotal}`
      );
    }
  }

  const roundsByNumber = new Map<number, typeof finalState.scoreHistory>();
  for (const e of finalState.scoreHistory) {
    if (!roundsByNumber.has(e.round)) roundsByNumber.set(e.round, []);
    roundsByNumber.get(e.round)!.push(e);
  }
  const sequence = computeHandSizeSequence(NUM_BOTS);
  for (const [roundNum, entries] of roundsByNumber) {
    const totalTricks = entries.reduce((sum, e) => sum + e.tricksWon, 0);
    const expectedHandSize = sequence[roundNum - 1];
    if (totalTricks !== expectedHandSize) {
      throw new Error(
        `Ronda ${roundNum}: suma de bazas ganadas (${totalTricks}) != cartas de la mano (${expectedHandSize})`
      );
    }
  }

  console.log("[sim] PASS ✅ - reparto, turnos, reglas de asistencia y puntaje consistentes.");
  console.log(
    "[sim] Puntajes finales:",
    finalState.players.map((p) => `${p.name}: ${p.totalScore}`).join(" | ")
  );
  process.exit(0);
}

main().catch((err) => {
  console.error("[sim] FAIL ❌", err);
  process.exit(1);
});
