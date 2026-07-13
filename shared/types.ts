// Tipos compartidos entre server y client. Sin dependencias externas
// para que se puedan importar tal cual desde ambos lados.

export type Suit = "oros" | "copas" | "espadas" | "bastos";
export type Rank = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 10 | 11 | 12;

export interface Card {
  suit: Suit;
  rank: Rank;
}

export interface RulesConfig {
  deckType: "spanish40";
  // Orden de fuerza de las cartas, de más débil a más fuerte.
  // Default: As bajo ... Rey alto. Ajustable a la variante que jueguen.
  rankOrder: Rank[];
  scoring: {
    exactBonus: number;
    perTrickPoints: number;
    // Puntos perdidos POR CADA baza de diferencia (numero negativo).
    missPenaltyPerDiff: number;
  };
  mustFollowSuit: boolean;
  // "Obligo": la ultima apuesta de la ronda no puede hacer que la suma
  // total de apuestas sea igual a la cantidad de bazas de la mano.
  forceMismatchOnLastBid: boolean;
}

export type RoomPhase =
  | "lobby"
  | "dealing"
  | "bidding"
  | "playing"
  | "round_scoring"
  | "game_end";

export interface PublicPlayer {
  id: string;
  name: string;
  seat: number;
  connected: boolean;
  handCount: number;
  bid: number | null;
  tricksWon: number;
  totalScore: number;
}

export interface PublicTrickPlay {
  playerId: string;
  card: Card;
}

export interface ScoreEntry {
  round: number;
  playerId: string;
  bid: number;
  tricksWon: number;
  points: number;
}

export interface PublicState {
  phase: RoomPhase;
  roomCode: string;
  players: PublicPlayer[];
  round: number;
  totalRounds: number;
  handSize: number;
  dealerSeat: number;
  turnPlayerId: string | null;
  currentTrick: PublicTrickPlay[];
  leadSuit: Suit | null;
  lastTrickWinnerId: string | null;
  scoreHistory: ScoreEntry[];
  hostId: string;
  minPlayers: number;
  maxPlayers: number;
}
