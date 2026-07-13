// Este archivo SOLO corre en el servidor. Nunca se importa desde el cliente.
import { randomInt } from "crypto";
import { Card, Rank, Suit } from "../../shared/types";

const SUITS: Suit[] = ["oros", "copas", "espadas", "bastos"];
const RANKS: Rank[] = [1, 2, 3, 4, 5, 6, 7, 10, 11, 12];

export function buildDeck(): Card[] {
  const deck: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      deck.push({ suit, rank });
    }
  }
  return deck;
}

/**
 * Fisher-Yates con crypto.randomInt (CSPRNG). Nunca usar Math.random()
 * para barajar: es predecible y no apto para juegos con dinero/competencia.
 */
export function secureShuffle<T>(input: T[]): T[] {
  const arr = [...input];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randomInt(0, i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}
