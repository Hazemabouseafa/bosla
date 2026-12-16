CREATE TABLE "LessonNote" (
    "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "courseId" TEXT NOT NULL REFERENCES "Course"("id") ON DELETE CASCADE ON UPDATE CASCADE,
    "lessonStableKey" TEXT NOT NULL,
    "id" TEXT NOT NULL,
    "at" INTEGER NOT NULL,
    "text" TEXT NOT NULL,
    "removed" BOOLEAN NOT NULL DEFAULT false,
    CONSTRAINT "LessonNote_pkey" PRIMARY KEY ("userId","courseId","lessonStableKey","id")
);
CREATE INDEX "LessonNote_courseId_idx" ON "LessonNote"("courseId");
