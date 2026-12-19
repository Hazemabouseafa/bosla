import type { PrismaService } from '../../core/prisma.service';

const courseFields = {
  id: true, slug: true, status: true, includedInMembership: true,
  publishedVersion: { select: { titleAr: true, titleEn: true } },
} as const;
const courseLinks = { select: { course: { select: courseFields } } } as const;
const programFields = {
  id: true, slug: true, titleAr: true, titleEn: true, status: true,
  includedInMembership: true, courses: courseLinks,
} as const;

export async function publicOffers(db: PrismaService) {
  const plans = await db.membershipPlan.findMany({
    where: { isActive: true, isVisible: true }, orderBy: { sortOrder: 'asc' },
  });
  const ids = plans.flatMap(p => p.currentRevisionId ? [p.currentRevisionId] : []);
  const revisions = ids.length ? await db.membershipPlanRevision.findMany({
    where: { id: { in: ids } },
    select: {
      id: true, planId: true, courses: courseLinks,
      learningPaths: { select: { learningPath: { select: programFields } } },
      diplomas: { select: { diploma: { select: programFields } } },
    },
  }) : [];
  return plans.map(plan => {
    const rev = revisions.find(r => r.id === plan.currentRevisionId && r.planId === plan.id);
    const paths = (rev?.learningPaths ?? []).map(r => r.learningPath).filter(eligible);
    const programs = (rev?.diplomas ?? []).map(r => r.diploma).filter(eligible);
    const links = [...(rev?.courses ?? []), ...paths.flatMap(p => p.courses), ...programs.flatMap(p => p.courses)];
    const courses = Array.from(new Map(links.map(l => l.course)
      .filter(c => eligible(c) && c.publishedVersion).map(c => [c.id, c])).values());
    const learningPaths = paths.map(({ courses: _, ...p }) => p);
    const diplomas = programs.map(({ courses: _, ...p }) => p);
    return { ...plan, includedContent: { courses, learningPaths, diplomas },
      coursesCount: courses.length, pathsCount: learningPaths.length, diplomasCount: diplomas.length };
  });
}

function eligible(item: { status: string; includedInMembership: boolean }) {
  return item.status === 'PUBLISHED' && item.includedInMembership;
}

export async function coverage(db: PrismaService) {
  const offers = await publicOffers(db);
  const ids = (kind: 'courses' | 'learningPaths' | 'diplomas') =>
    new Set(offers.flatMap(p => p.includedContent[kind].map(item => item.id)));
  return { courses: ids('courses'), paths: ids('learningPaths'), diplomas: ids('diplomas') };
}
