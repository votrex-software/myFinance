import type { PrismaClient } from "../generated/prisma/client";
import { DEFAULT_AUTO_LOGOUT_MINUTES, idleExpired } from "../lib/settings";

export type SessionLike = {
  session: { id: string; userId: string; updatedAt?: Date | string; createdAt?: Date | string };
};

export async function validateSessionActivity(
  prisma: PrismaClient,
  session: SessionLike,
  now = new Date(),
): Promise<boolean> {
  const { id, userId } = session.session;
  const settings = await prisma.userSettings.findUnique({ where: { userId }, select: { autoLogoutMinutes: true } });
  const minutes = settings?.autoLogoutMinutes ?? DEFAULT_AUTO_LOGOUT_MINUTES;
  const lastActiveAt = new Date(session.session.updatedAt ?? session.session.createdAt ?? now);
  if (idleExpired(lastActiveAt, minutes, now)) {
    await prisma.authSession.deleteMany({ where: { id, userId } });
    return false;
  }
  if (now.getTime() - lastActiveAt.getTime() > 60_000) {
    await prisma.authSession.updateMany({ where: { id, userId }, data: { updatedAt: now } });
  }
  return true;
}
