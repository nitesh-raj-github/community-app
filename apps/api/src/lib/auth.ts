import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";

const accessSecret = process.env.JWT_ACCESS_SECRET ?? "dev-access-secret";
const refreshSecret = process.env.JWT_REFRESH_SECRET ?? "dev-refresh-secret";
const accessTtl = process.env.ACCESS_TOKEN_TTL ?? "15m";
const refreshDays = Number(process.env.REFRESH_TOKEN_TTL_DAYS ?? 14);

export type AuthPayload = {
  userId: string;
  role: "MEMBER" | "ADMIN";
};

export async function hashPassword(password: string): Promise<string> {
  return await bcrypt.hash(password, 10);
}

export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  return await bcrypt.compare(password, hash);
}

export function signAccessToken(payload: AuthPayload): string {
  return jwt.sign(payload, accessSecret, { expiresIn: accessTtl } as jwt.SignOptions);
}

export function signRefreshToken(payload: AuthPayload): { token: string; expiresAt: Date } {
  const expiresAt = new Date(Date.now() + refreshDays * 24 * 60 * 60 * 1000);
  return {
    token: jwt.sign(payload, refreshSecret, { expiresIn: `${refreshDays}d` } as jwt.SignOptions),
    expiresAt
  };
}

export function verifyAccessToken(token: string): AuthPayload {
  return jwt.verify(token, accessSecret) as AuthPayload;
}

export function verifyRefreshToken(token: string): AuthPayload {
  return jwt.verify(token, refreshSecret) as AuthPayload;
}
