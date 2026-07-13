import { Room, Client } from "colyseus";
import { Card, PublicState, RulesConfig, ScoreEntry } from "../../shared/types";
import {
  DEFAULT_RULES,
  computeHandSizeSequence,
  scoreRound,
  resolveTrickWinner,
  canPlayCard,
  validateBid,
} from "../../shared/rules";
import { buildDeck, secureShuffle } from "./deck";
import { verifySupabaseToken, AuthedUser } from "./auth";
import { upsertProfile, persistGameResults, FinishedPlayer } from "./db";

// Los jugadores se identifican por userId (Supabase, estable entre
// reconexiones), no por sessionId de Colyseus (que cambia cada vez que el
// socket se reconecta). sessionToUser traduce el sessionId de cada mensaje
// entrante al userId real.
interface InternalPlayer {
  userId: string;
  username: string;
  seat: number;
  connected: boolean;
  currentSessionId: string | null;
  hand: Card[];
  bid: number | null;
  tricksWon: number;
  totalScore: number;
}

const MIN_PLAYERS = 3;
const MAX_PLAYERS = 8;

export class PodridaRoom extends Room {
  private rules: RulesConfig = DEFAULT_RULES;
  private players = new Map<string, InternalPlayer>(); // key: userId
  private sessionToUser = new Map<string, string>(); // sessionId -> userId
  private seatOrder: string[] = []; // userIds
  private hostId = ""; // userId

  private phase: PublicState["phase"] = "lobby";
  private handSizeSequence: number[] = [];
  private round = 0;
  private handSize = 0;
  private dealerSeat = 0;
  private turnIndex = 0;
  private currentTrick: { playerId: string; card: Card }[] = [];
  private leadSuit: Card["suit"] | null = null;
  private lastTrickWinnerId: string | null = null;
  private scoreHistory: ScoreEntry[] = [];

  onCreate(options: { rules?: Partial<RulesConfig> }) {
    this.maxClients = MAX_PLAYERS;
    if (options?.rules) {
      this.rules = { ...DEFAULT_RULES, ...options.rules, scoring: { ...DEFAULT_RULES.scoring, ...options.rules.scoring } };
    }

    this.onMessage("start-game", (client) => this.handleStartGame(client));
    this.onMessage("bid", (client, message: { value: number }) => this.handleBid(client, message));
    this.onMessage("play-card", (client, message: { card: Card }) => this.handlePlayCard(client, message));
    this.onMessage("next-round", (client) => this.handleNextRound(client));

    console.log(`[PodridaRoom] creada ${this.roomId}`);
  }

  async onAuth(_client: Client, options: { token?: string }): Promise<AuthedUser> {
    // lanza si el token es invalido/expirado -> Colyseus rechaza la conexion.
    return verifySupabaseToken(options?.token);
  }

  async onJoin(client: Client, options: { name?: string }) {
    const auth = client.auth as AuthedUser;
    const username = (options?.name || auth.email?.split("@")[0] || "Jugador").slice(0, 20);
    upsertProfile(auth.userId, username).catch((err) => console.error("[db] upsertProfile:", err));

    this.sessionToUser.set(client.sessionId, auth.userId);

    const existing = this.players.get(auth.userId);
    if (existing) {
      existing.connected = true;
      existing.currentSessionId = client.sessionId;
      existing.username = username;
      this.sendHand(client, existing.hand);
      this.broadcastPublicState();
      return;
    }

    if (this.phase !== "lobby") {
      client.leave();
      return;
    }
    if (this.players.size >= MAX_PLAYERS) {
      client.leave();
      return;
    }

    const seat = this.players.size;
    const player: InternalPlayer = {
      userId: auth.userId,
      username,
      seat,
      connected: true,
      currentSessionId: client.sessionId,
      hand: [],
      bid: null,
      tricksWon: 0,
      totalScore: 0,
    };
    this.players.set(auth.userId, player);
    this.seatOrder.push(auth.userId);
    if (!this.hostId) this.hostId = auth.userId;

    this.broadcastPublicState();
  }

  onLeave(client: Client) {
    const userId = this.sessionToUser.get(client.sessionId);
    this.sessionToUser.delete(client.sessionId);
    if (!userId) return;
    const player = this.players.get(userId);
    if (!player) return;

    if (this.phase === "lobby") {
      this.players.delete(userId);
      this.seatOrder = this.seatOrder.filter((id) => id !== userId);
      if (this.hostId === userId) {
        this.hostId = this.seatOrder[0] || "";
      }
      this.broadcastPublicState();
      return;
    }

    player.connected = false;
    if (player.currentSessionId === client.sessionId) player.currentSessionId = null;
    this.broadcastPublicState();
  }

  // ---------- flujo de partida ----------

  private handleStartGame(client: Client) {
    const userId = this.sessionToUser.get(client.sessionId);
    if (userId !== this.hostId) return;
    if (this.phase !== "lobby") return;
    if (this.players.size < MIN_PLAYERS) return;

    this.handSizeSequence = computeHandSizeSequence(this.players.size);
    this.round = 0;
    this.dealerSeat = 0;
    this.scoreHistory = [];
    this.nextRound();
  }

  private nextRound() {
    this.round += 1;
    if (this.round > this.handSizeSequence.length) {
      this.phase = "game_end";
      this.broadcastPublicState();
      this.saveFinishedGame();
      return;
    }

    this.handSize = this.handSizeSequence[this.round - 1];
    this.phase = "dealing";
    this.currentTrick = [];
    this.leadSuit = null;
    this.lastTrickWinnerId = null;

    const deck = secureShuffle(buildDeck());
    for (const userId of this.seatOrder) {
      const player = this.players.get(userId)!;
      player.hand = deck.splice(0, this.handSize);
      player.bid = null;
      player.tricksWon = 0;
      this.sendHandTo(userId, player.hand);
    }

    this.phase = "bidding";
    this.turnIndex = (this.dealerSeat + 1) % this.seatOrder.length;
    this.broadcastPublicState();
  }

  private handleBid(client: Client, message: { value: number }) {
    if (this.phase !== "bidding") return;
    const userId = this.sessionToUser.get(client.sessionId);
    const currentTurnId = this.seatOrder[this.turnIndex];
    if (!userId || userId !== currentTurnId) return;

    const player = this.players.get(userId)!;
    const bidsPlaced = this.seatOrder.filter((id) => this.players.get(id)!.bid !== null).length;
    const isLastBidder = bidsPlaced === this.seatOrder.length - 1;
    const bidsSoFarSum = this.seatOrder.reduce((sum, id) => {
      const b = this.players.get(id)!.bid;
      return sum + (b ?? 0);
    }, 0);

    const validation = validateBid(message?.value, this.handSize, isLastBidder, bidsSoFarSum, this.rules);
    if (!validation.ok) {
      client.send("error", { message: validation.reason });
      return;
    }

    player.bid = message.value;
    this.turnIndex = (this.turnIndex + 1) % this.seatOrder.length;

    const allBid = this.seatOrder.every((id) => this.players.get(id)!.bid !== null);
    if (allBid) {
      this.phase = "playing";
      this.turnIndex = (this.dealerSeat + 1) % this.seatOrder.length;
    }
    this.broadcastPublicState();
  }

  private handlePlayCard(client: Client, message: { card: Card }) {
    if (this.phase !== "playing") return;
    const userId = this.sessionToUser.get(client.sessionId);
    const currentTurnId = this.seatOrder[this.turnIndex];
    if (!userId || userId !== currentTurnId) return;

    const player = this.players.get(userId)!;
    const card = message?.card;
    if (!canPlayCard(player.hand, card, this.leadSuit, this.rules)) {
      client.send("error", { message: "Jugada invalida." });
      return;
    }

    player.hand = player.hand.filter((c) => !(c.suit === card.suit && c.rank === card.rank));
    this.sendHand(client, player.hand); // el cliente necesita saber que esa carta ya no esta en su mano
    this.currentTrick.push({ playerId: userId, card });
    if (this.currentTrick.length === 1) this.leadSuit = card.suit;

    if (this.currentTrick.length === this.seatOrder.length) {
      const winnerId = resolveTrickWinner(this.currentTrick, this.leadSuit!, this.rules);
      this.players.get(winnerId)!.tricksWon += 1;
      this.lastTrickWinnerId = winnerId;
      this.currentTrick = [];
      this.leadSuit = null;
      this.turnIndex = this.seatOrder.indexOf(winnerId);

      const handFinished = player.hand.length === 0;
      if (handFinished) {
        this.finishRound();
        return;
      }
    } else {
      this.turnIndex = (this.turnIndex + 1) % this.seatOrder.length;
    }

    this.broadcastPublicState();
  }

  private finishRound() {
    for (const userId of this.seatOrder) {
      const p = this.players.get(userId)!;
      const points = scoreRound(p.bid ?? 0, p.tricksWon, this.rules);
      p.totalScore += points;
      this.scoreHistory.push({
        round: this.round,
        playerId: userId,
        bid: p.bid ?? 0,
        tricksWon: p.tricksWon,
        points,
      });
    }
    this.phase = "round_scoring";
    this.dealerSeat = (this.dealerSeat + 1) % this.seatOrder.length;
    this.broadcastPublicState();
  }

  private handleNextRound(client: Client) {
    const userId = this.sessionToUser.get(client.sessionId);
    if (userId !== this.hostId) return;
    if (this.phase !== "round_scoring") return;
    this.nextRound();
  }

  private saveFinishedGame() {
    const players: FinishedPlayer[] = this.seatOrder.map((userId) => {
      const p = this.players.get(userId)!;
      return { userId: p.userId, username: p.username, totalScore: p.totalScore };
    });
    persistGameResults(this.roomId, this.handSizeSequence.length, players).catch((err) =>
      console.error("[db] persistGameResults:", err)
    );
  }

  // ---------- comunicacion ----------

  private sendHandTo(userId: string, hand: Card[]) {
    const player = this.players.get(userId);
    if (!player?.currentSessionId) return;
    const client = this.clients.find((c) => c.sessionId === player.currentSessionId);
    if (client) this.sendHand(client, hand);
  }

  private sendHand(client: Client, hand: Card[]) {
    client.send("hand", hand);
  }

  private buildPublicState(): PublicState {
    return {
      phase: this.phase,
      roomCode: this.roomId,
      players: this.seatOrder.map((id) => {
        const p = this.players.get(id)!;
        return {
          id: p.userId,
          name: p.username,
          seat: p.seat,
          connected: p.connected,
          handCount: p.hand.length,
          bid: p.bid,
          tricksWon: p.tricksWon,
          totalScore: p.totalScore,
        };
      }),
      round: this.round,
      totalRounds: this.handSizeSequence.length,
      handSize: this.handSize,
      dealerSeat: this.dealerSeat,
      turnPlayerId: this.seatOrder[this.turnIndex] ?? null,
      currentTrick: this.currentTrick.map((t) => ({ playerId: t.playerId, card: t.card })),
      leadSuit: this.leadSuit,
      lastTrickWinnerId: this.lastTrickWinnerId,
      scoreHistory: this.scoreHistory,
      hostId: this.hostId,
      minPlayers: MIN_PLAYERS,
      maxPlayers: MAX_PLAYERS,
    };
  }

  private broadcastPublicState() {
    this.broadcast("state", this.buildPublicState());
  }
}
