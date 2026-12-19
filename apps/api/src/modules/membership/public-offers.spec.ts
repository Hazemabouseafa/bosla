import { describe, expect, it, vi } from 'vitest';
import type { PrismaService } from '../../core/prisma.service';
import { coverage, publicOffers } from './public-offers';

function fixture() {
  const course = { id: 'one', status: 'PUBLISHED', publishedVersion: { titleAr: 'الأول' }, includedInMembership: true };
  const path = { ...course, id: 'path', courses: [{ course }, { course: { ...course, id: 'two' } }] };
  const findMany = vi.fn().mockResolvedValue([{ id: 'plan', currentRevisionId: 'rev' }]);
  const db = {
    membershipPlan: { findMany },
    membershipPlanRevision: { findMany: vi.fn().mockResolvedValue([{
      id: 'rev', planId: 'plan', courses: [{ course },
        { course: { ...course, id: 'draft', status: 'DRAFT' } },
        { course: { ...course, id: 'missing', publishedVersion: null } },
        { course: { ...course, id: 'excluded', includedInMembership: false } }],
      learningPaths: [{ learningPath: path }, { learningPath: { ...path, status: 'DRAFT', id: 'secret' } }],
      diplomas: [{ diploma: { ...path, id: 'degree' } }],
    }]) },
  } as unknown as PrismaService;
  return { db, findMany };
}

describe('public membership offers', () => {
  it('counts only published eligible courses once across the full offer', async () => {
    const { db, findMany } = fixture();
    const [offer] = await publicOffers(db);
    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { isActive: true, isVisible: true } }));
    expect(offer).toMatchObject({ coursesCount: 2, pathsCount: 1, diplomasCount: 1 });
    expect(offer.includedContent.learningPaths[0]).not.toHaveProperty('courses');
    expect(await coverage(db)).toEqual({ courses: new Set(['one', 'two']), paths: new Set(['path']), diplomas: new Set(['degree']) });
  });
  it('never substitutes another plan revision', async () => {
    const { db, findMany } = fixture();
    findMany.mockResolvedValue([{ id: 'other', currentRevisionId: 'rev' }]);
    expect((await publicOffers(db))[0].coursesCount).toBe(0);
  });
});
