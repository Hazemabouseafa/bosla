-- Additive migration: per-user Course Intro Video watch/skip state
CREATE TABLE "CourseIntroState" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "courseId" TEXT NOT NULL,
    "watchedAt" TIMESTAMP(3),
    "skippedAt" TIMESTAMP(3),
    "lastPositionSeconds" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CourseIntroState_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CourseIntroState_userId_courseId_key" ON "CourseIntroState"("userId", "courseId");
CREATE INDEX "CourseIntroState_courseId_idx" ON "CourseIntroState"("courseId");

ALTER TABLE "CourseIntroState"
  ADD CONSTRAINT "CourseIntroState_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "CourseIntroState"
  ADD CONSTRAINT "CourseIntroState_courseId_fkey"
  FOREIGN KEY ("courseId") REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE;
