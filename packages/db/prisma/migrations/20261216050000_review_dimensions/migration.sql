ALTER TABLE "CourseReview"
  ADD COLUMN "contentRating" INTEGER CHECK ("contentRating" BETWEEN 1 AND 5),
  ADD COLUMN "practiceRating" INTEGER CHECK ("practiceRating" BETWEEN 1 AND 5);
