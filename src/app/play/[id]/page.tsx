import type { Metadata } from "next";
import { GameScreen } from "@/components/game/GameScreen";

export const metadata: Metadata = { title: "Playing" };

export default async function PlayPage({ params }: PageProps<"/play/[id]">) {
  const { id } = await params;
  return <GameScreen gameId={id} />;
}
