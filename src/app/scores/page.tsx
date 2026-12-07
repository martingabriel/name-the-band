import type { Metadata } from "next";
import { ScoresScreen } from "@/components/ScoresScreen";
import { difficultySchema } from "@/lib/api/validation";

export const metadata: Metadata = { title: "Best scores" };

export default async function ScoresPage({ searchParams }: PageProps<"/scores">) {
  const { difficulty } = await searchParams;
  const parsed = difficultySchema.safeParse(difficulty);
  return <ScoresScreen initialDifficulty={parsed.success ? parsed.data : "medium"} />;
}
