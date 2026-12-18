import { ensureDatabase } from "@/db/bootstrap";
import { database } from "@/lib/platform";

export const TRAINING_VISIBILITY_KEY = "training.visible";

// A missing setting or unavailable database must never publish the page.
export async function isTrainingVisible(): Promise<boolean> {
  try {
    await ensureDatabase();
    const row = await database()
      .prepare("SELECT published_value FROM content_entries WHERE key = ? AND published_at IS NOT NULL")
      .bind(TRAINING_VISIBILITY_KEY)
      .first<{ published_value: string }>();
    return row?.published_value === "true";
  } catch {
    return false;
  }
}
