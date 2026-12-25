import { argon2id, hash, verify } from "argon2";
import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().pipe(z.email().max(254));
export const passwordSchema = z.string().min(15).max(128);
export const loginSchema = z.object({
  email: z.string().max(254),
  password: z.string().min(1).max(128),
});

export function hashPassword(password: string): Promise<string> {
  return hash(password, { type: argon2id, memoryCost: 65536, timeCost: 3, parallelism: 1 });
}

export function verifyPassword({ hash: passwordHash, password }: { hash: string; password: string }): Promise<boolean> {
  return verify(passwordHash, password);
}
