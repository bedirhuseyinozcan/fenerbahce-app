import { useAnthemControls } from "@/context/AnthemPlayerContext";
import { useSegments } from "expo-router";

export function useMiniPlayerInset(extraHeight = 76): number {
  const { hasActivated, miniDismissed } = useAnthemControls();
  const segments = useSegments();
  const segmentList = segments as readonly string[];
  const isOnMarslar = segmentList.includes("marslar");

  return hasActivated && !miniDismissed && !isOnMarslar ? extraHeight : 0;
}
