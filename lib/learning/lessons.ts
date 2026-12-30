import { and, desc, eq, isNull, isNotNull } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { lessons } from "@/lib/db/schema";

// Lessons are standing guidance for the morning brief, in plain words.
// Maestro writes them from feedback and from Meta changes by the people it learns from ("maestro"). Admins write or edit them too ("person"), by hand or by telling Maestro in their own words (./guidance).
// Removing one keeps the row, so Maestro can see it was turned down and not learn it again.

export type Lesson = typeof lessons.$inferSelect;

export const LESSON_MAX = 500;
export const ACTIVE_LESSON_LIMIT = 30;

export async function activeLessons(clientId: string) {
  return getDb()
    .select()
    .from(lessons)
    .where(and(eq(lessons.clientId, clientId), isNull(lessons.removedAt)))
    .orderBy(lessons.createdAt);
}

export async function removedLessons(clientId: string, limit = 20) {
  return getDb()
    .select()
    .from(lessons)
    .where(and(eq(lessons.clientId, clientId), isNotNull(lessons.removedAt)))
    .orderBy(desc(lessons.removedAt))
    .limit(limit);
}

export async function addLesson(
  clientId: string,
  input: { text: string; source: "maestro" | "person"; createdBy: string; feedbackIds?: string[]; changeIds?: string[]; guidanceIds?: string[] },
) {
  const [row] = await getDb()
    .insert(lessons)
    .values({
      clientId,
      text: input.text.trim().slice(0, LESSON_MAX),
      source: input.source,
      createdBy: input.createdBy,
      feedbackIds: input.feedbackIds ?? [],
      changeIds: input.changeIds ?? [],
      guidanceIds: input.guidanceIds ?? [],
    })
    .returning();
  return row;
}

export async function editLesson(clientId: string, id: string, text: string, by: string) {
  const rows = await getDb()
    .update(lessons)
    .set({ text: text.trim().slice(0, LESSON_MAX), updatedAt: new Date(), updatedBy: by })
    .where(and(eq(lessons.id, id), eq(lessons.clientId, clientId), isNull(lessons.removedAt)))
    .returning({ id: lessons.id });
  return rows.length > 0;
}

export async function removeLesson(clientId: string, id: string, by: string) {
  const rows = await getDb()
    .update(lessons)
    .set({ removedAt: new Date(), removedBy: by })
    .where(and(eq(lessons.id, id), eq(lessons.clientId, clientId), isNull(lessons.removedAt)))
    .returning({ id: lessons.id });
  return rows.length > 0;
}
