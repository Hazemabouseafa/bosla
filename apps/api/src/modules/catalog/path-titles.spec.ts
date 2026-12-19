import { describe, expect, it, vi } from 'vitest';
import { CatalogService } from './catalog.service';

describe('public learning path titles', () => {
  const title = { titleAr: 'أول مشروع بيطري', titleEn: 'First veterinary project' };
  const path = { courses: [
    { course: { status: 'DRAFT', publishedVersion: null, draftVersion: { ...title, descriptionAr: 'private' } } },
    { course: { status: 'PUBLISHED', publishedVersion: title, draftVersion: { titleAr: 'private rename' } } },
  ] };
  const findMany = vi.fn(async () => [path]);
  const findFirst = vi.fn(async () => path);
  const service = new CatalogService({ learningPath: { findMany, findFirst }, membershipPlan: { findMany: async () => [] } } as unknown as ConstructorParameters<typeof CatalogService>[0]);

  it('returns only the planned title for upcoming courses on both public surfaces', async () => {
    const [list] = await service.listPublishedLearningPaths();
    const details = await service.getPublishedLearningPathBySlug('path');
    for (const result of [list, details]) {
      expect(result.courses[0].course).toEqual({ status: 'DRAFT', publishedVersion: null, listingTitle: title });
      expect(result.courses[1].course).toEqual({ status: 'PUBLISHED', publishedVersion: title, listingTitle: null });
    }
    for (const query of [findFirst, findMany]) {
      expect(query).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ status: 'PUBLISHED' }) }));
    }
  });
});
