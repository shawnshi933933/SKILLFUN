import { aiModelSelectionsTable, db } from "@workspace/db";
import { eq } from "drizzle-orm";
import type { ModelCandidate } from "./ai-models.js";

export interface StoredAiModelSelection {
  modelId: string;
  promptPrice: string | null;
  completionPrice: string | null;
  validatedAt: Date;
}

export async function loadAiModelSelection(
  routerBaseUrl: string,
): Promise<StoredAiModelSelection | null> {
  const [selection] = await db
    .select({
      modelId: aiModelSelectionsTable.modelId,
      promptPrice: aiModelSelectionsTable.promptPrice,
      completionPrice: aiModelSelectionsTable.completionPrice,
      validatedAt: aiModelSelectionsTable.validatedAt,
    })
    .from(aiModelSelectionsTable)
    .where(eq(aiModelSelectionsTable.routerBaseUrl, routerBaseUrl))
    .limit(1);

  return selection ?? null;
}

export async function saveAiModelSelection(
  routerBaseUrl: string,
  selection: Pick<ModelCandidate, "modelId" | "promptPrice" | "completionPrice">,
): Promise<void> {
  const now = new Date();
  await db
    .insert(aiModelSelectionsTable)
    .values({
      routerBaseUrl,
      modelId: selection.modelId,
      promptPrice: selection.promptPrice,
      completionPrice: selection.completionPrice,
      validatedAt: now,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: aiModelSelectionsTable.routerBaseUrl,
      set: {
        modelId: selection.modelId,
        promptPrice: selection.promptPrice,
        completionPrice: selection.completionPrice,
        validatedAt: now,
        updatedAt: now,
      },
    });
}

export async function clearAiModelSelection(routerBaseUrl: string): Promise<void> {
  await db
    .delete(aiModelSelectionsTable)
    .where(eq(aiModelSelectionsTable.routerBaseUrl, routerBaseUrl));
}