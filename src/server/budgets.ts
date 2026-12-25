import type { PrismaClient } from "../generated/prisma/client";

export async function listBudgets(prisma: PrismaClient, userId: string) {
  return prisma.budget.findMany({
    where: { userId },
    include: { category: { select: { name: true } } },
    orderBy: [{ startDate: "desc" }, { id: "desc" }],
  });
}

export async function deleteBudget(prisma: PrismaClient, userId: string, id: string) {
  const result = await prisma.budget.deleteMany({ where: { id, userId } });
  return result.count === 1;
}
