import "server-only";

import { countGeneratedAnswers } from "./answers";
import { countCompletedQuizzes } from "./quizzes";
import { countSavedAnswers } from "./saved-answers";
import type { DbClient } from "./types";

/** Headline numbers for the dashboard's Study Overview. */
export interface DashboardStats {
  answersGenerated: number;
  quizzesCompleted: number;
  savedAnswers: number;
}

/** Three cheap count queries in parallel. Throws if any fails. */
export async function getDashboardStats(db: DbClient, userId: string): Promise<DashboardStats> {
  const [answersGenerated, quizzesCompleted, savedAnswers] = await Promise.all([
    countGeneratedAnswers(db, userId),
    countCompletedQuizzes(db, userId),
    countSavedAnswers(db, userId),
  ]);
  return { answersGenerated, quizzesCompleted, savedAnswers };
}
