import {
  BOSLA_POLICY_SLUGS,
  buildNonDestructivePolicyUpsertPlan,
  type BoslaPolicySlug,
} from '@bosla/shared';
import type { PrismaClient } from '@bosla/db';

/**
 * Repeatable, non-destructive policy import:
 * - Creates missing canonical policies (`privacy`, `terms`, `return-refund`).
 * - Upgrades pre-2026 legacy placeholder rows once if never modified by an Admin.
 * - Preserves all Admin edits across repeat runs, deployments, and publishes.
 */
export async function ensurePoliciesImportedNonDestructive(
  prisma: Pick<PrismaClient, 'cmsPage'>,
  slugs: readonly BoslaPolicySlug[] = BOSLA_POLICY_SLUGS,
  updatedById?: string,
): Promise<void> {
  const existingRows = await prisma.cmsPage
    .findMany({
      where: { slug: { in: [...slugs] } },
    })
    .catch(() => null);
  if (!existingRows) return;

  const bySlug = new Map(existingRows.map((row) => [row.slug, row]));
  for (const slug of slugs) {
    const plan = buildNonDestructivePolicyUpsertPlan(slug, bySlug.get(slug));
    if (plan.action === 'create' && plan.createData) {
      try {
        await prisma.cmsPage.create({
          data: {
            ...(plan.createData as any),
            ...(updatedById ? { updatedById } : {}),
          },
        });
      } catch {
        // Ignore concurrent creation race on startup/requests
      }
    } else if (
      (plan.action === 'upgrade_legacy' || plan.action === 'fill_missing_en') &&
      plan.updateData
    ) {
      await prisma.cmsPage
        .update({
          where: { slug },
          data: {
            ...(plan.updateData as any),
            ...(updatedById ? { updatedById } : {}),
          },
        })
        .catch(() => {});
    }
  }
}
