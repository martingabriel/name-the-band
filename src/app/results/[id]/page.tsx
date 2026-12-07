import type { Metadata } from "next";
import { ResultsScreen } from "@/components/ResultsScreen";

export const metadata: Metadata = { title: "Results" };

export default async function ResultsPage({ params }: PageProps<"/results/[id]">) {
  const { id } = await params;
  return <ResultsScreen gameId={id} />;
}
