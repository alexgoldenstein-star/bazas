// Verificacion de la sesion de Supabase Auth. Los JWT que emite Supabase
// estan firmados (HS256) con el "JWT Secret" del proyecto (Dashboard ->
// Settings -> API -> JWT Settings). Verificarlo localmente evita tener que
// pegarle a la red por cada conexion.
import jwt from "jsonwebtoken";

export interface AuthedUser {
  userId: string;
  email: string | null;
}

const JWT_SECRET = process.env.SUPABASE_JWT_SECRET || "";

export function verifySupabaseToken(token: string | undefined | null): AuthedUser {
  if (!token) throw new Error("Falta el token de sesion.");

  if (!JWT_SECRET) {
    // Modo dev/test: si el server todavia no tiene Supabase configurado,
    // acepta tokens con formato "test:<userId>:<email>" para poder correr
    // el juego localmente y la simulacion de bots sin una cuenta real.
    // En produccion SUPABASE_JWT_SECRET siempre esta seteada, asi que este
    // atajo queda inalcanzable.
    if (token.startsWith("test:")) {
      const [, userId, email] = token.split(":");
      if (!userId) throw new Error("Token de test invalido.");
      return { userId, email: email || null };
    }
    throw new Error("El servidor no tiene configurado SUPABASE_JWT_SECRET.");
  }

  const payload = jwt.verify(token, JWT_SECRET) as jwt.JwtPayload;
  if (!payload.sub) throw new Error("Token invalido: sin sub.");

  return {
    userId: payload.sub,
    email: (payload as any).email ?? null,
  };
}
