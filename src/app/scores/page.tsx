import type { Metadata } from "next";
import { ScoresScreen } from "@/components/ScoresScreen";
import { difficultySchema, genreSchema } from "@/lib/api/validation";

export const metadata: Metadata = { title: "Best scores" };

export default async function ScoresPage({ searchParams }: PageProps<"/scores">) {
  const { genre, difficulty } = await searchParams;
  const parsedGenre = genreSchema.safeParse(genre);
  const parsedDifficulty = difficultySchema.safeParse(difficulty);
  return (
    <ScoresScreen
      initialGenre={parsedGenre.success ? parsedGenre.data : null}
      initialDifficulty={parsedDifficulty.success ? parsedDifficulty.data : "medium"}
    />
  );
}
