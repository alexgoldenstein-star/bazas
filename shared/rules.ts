// Motor de reglas de "La Podrida" - funciones puras, testeables sin
// tocar la capa de red. Ni esto ni types.ts tienen dependencias externas.

import { Card, Rank, RulesConfig } from "./types";

export const DEFAULT_RULES: RulesConfig = {
  deckType: "spanish40",
  rankOrder: [1, 2, 3, 4, 5, 6, 7, 10, 11, 12], // As bajo ... Rey alto
  scoring: { exactBonus: 10, perTrickPoints: 1, missPenaltyPerDiff: -1 },
  mustFollowSuit: true,
  forceMismatchOnLastBid: false,
};

/**
 * Variante "piramide": la cantidad de cartas por mano sube de 1 hasta el
 * maximo posible segun la cantidad de jugadores, y despues vuelve a bajar
 * hasta 1. Ej. con 4 jugadores (max = floor(40/4) = 10):
 * 1,2,...,10,9,...,1  -> 19 rondas en total.
 */
export function computeHandSizeSequence(
  numPlayers: number,
  deckSize = 40
): number[] {
  const max = Math.floor(deckSize / numPlayers);
  const up = Array.from({ length: max }, (_, i) => i + 1);
  const down = [...up].reverse().slice(1);
  return [...up, ...down];
}

export function cardStrength(card: Card, rules: RulesConfig): number {
  return rules.rankOrder.indexOf(card.rank as Rank);
}

export function scoreRound(
  bid: number,
  tricksWon: number,
  rules: RulesConfig
): number {
  if (bid === tricksWon) {
    return rules.scoring.exactBonus + tricksWon * rules.scoring.perTrickPoints;
  }
  const diff = Math.abs(bid - tricksWon);
  return diff * rules.scoring.missPenaltyPerDiff;
}

/** Determina el ganador de una baza ya completa (una jugada por jugador). */
export function resolveTrickWinner(
  plays: { playerId: string; card: Card }[],
  leadSuit: Card["suit"],
  rules: RulesConfig
): string {
  let winner = plays[0];
  for (const p of plays.slice(1)) {
    const pFollows = p.card.suit === leadSuit;
    const wFollows = winner.card.suit === leadSuit;
    if (pFollows && wFollows) {
      if (cardStrength(p.card, rules) > cardStrength(winner.card, rules)) {
        winner = p;
      }
    } else if (pFollows && !wFollows) {
      winner = p;
    }
    // si ninguna de las dos sigue el palo, no puede ganar (no hay triunfo)
  }
  return winner.playerId;
}

/** Valida server-side si una carta puede jugarse dado el estado de la mesa. */
export function canPlayCard(
  hand: Card[],
  card: Card,
  leadSuit: Card["suit"] | null,
  rules: RulesConfig
): boolean {
  const hasCard = hand.some((c) => c.suit === card.suit && c.rank === card.rank);
  if (!hasCard) return false;
  if (!leadSuit || !rules.mustFollowSuit) return true;
  if (card.suit === leadSuit) return true;
  const hasLeadSuit = hand.some((c) => c.suit === leadSuit);
  return !hasLeadSuit; // solo se puede "descartar" si no tiene el palo pedido
}

/** Valida una apuesta, incluyendo la regla de "obligo" si esta activa. */
export function validateBid(
  value: number,
  handSize: number,
  isLastBidder: boolean,
  bidsSoFarSum: number,
  rules: RulesConfig
): { ok: boolean; reason?: string } {
  if (!Number.isInteger(value) || value < 0 || value > handSize) {
    return { ok: false, reason: "La apuesta debe ser entre 0 y la cantidad de cartas de la mano." };
  }
  if (rules.forceMismatchOnLastBid && isLastBidder) {
    if (bidsSoFarSum + value === handSize) {
      return { ok: false, reason: "Obligo: la suma de apuestas no puede igualar la cantidad de bazas." };
    }
  }
  return { ok: true };
}
