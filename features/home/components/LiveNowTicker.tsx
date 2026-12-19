import CloudinaryImage from "@/components/CloudinaryImage";
import { LivePill } from "@/components/ui/LivePulseDot";
import { Radius } from "@/constants/theme";
import { useAppTheme } from "@/context/ThemeContext";
import type { MatchData } from "@/types";
import Ionicons from "@expo/vector-icons/Ionicons";
import { memo } from "react";
import {
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

interface LiveNowTickerProps {
  liveMatches: MatchData[];
  onPressMatch: (matchId: string) => void;
}

export const LiveNowTicker = memo(function LiveNowTicker({
  liveMatches,
  onPressMatch,
}: LiveNowTickerProps) {
  const { theme, brand } = useAppTheme();

  if (liveMatches.length === 0) return null;

  return (
    <View style={styles.wrapper}>
      <View style={styles.headerRow}>
        <LivePill label={`CANLI SKOR (${liveMatches.length})`} compact />
        <Text style={[styles.hintText, { color: theme.secondaryText }]}>
          15 sn&apos;de bir otomatik güncellenir
        </Text>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        {liveMatches.map((m) => (
          <TouchableOpacity
            key={m.id}
            style={[
              styles.liveCard,
              {
                backgroundColor: theme.cardBackground,
                borderColor: brand.liveRed,
              },
            ]}
            onPress={() => onPressMatch(m.id)}
            activeOpacity={0.82}
          >
            <View style={styles.cardTop}>
              <Text
                style={[styles.compText, { color: theme.accent }]}
                numberOfLines={1}
              >
                {m.branch} • {m.competition}
              </Text>
              <View
                style={[styles.clockBadge, { backgroundColor: `${brand.liveRed}20` }]}
              >
                <Text style={[styles.clockText, { color: brand.liveRed }]}>
                  {m.liveClock || "CANLI"}
                </Text>
              </View>
            </View>

            <View style={styles.scoreRow}>
              <View style={styles.teamSide}>
                <CloudinaryImage
                  publicId={
                    m.homeLogo ||
                    (m.homeTeam.toLowerCase().includes("fenerbah")
                      ? "fener.png"
                      : "")
                  }
                  style={styles.miniLogo}
                  contentFit="contain"
                />
                <Text
                  style={[styles.teamLabel, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {m.homeTeam}
                </Text>
              </View>

              <View
                style={[styles.scorePill, { backgroundColor: brand.navy }]}
              >
                <Text style={[styles.scoreText, { color: brand.yellow }]}>
                  {m.homeScore ?? "0"} - {m.awayScore ?? "0"}
                </Text>
              </View>

              <View style={styles.teamSideRight}>
                <Text
                  style={[styles.teamLabelRight, { color: theme.text }]}
                  numberOfLines={1}
                >
                  {m.awayTeam}
                </Text>
                <CloudinaryImage
                  publicId={
                    m.awayLogo ||
                    (m.awayTeam.toLowerCase().includes("fenerbah")
                      ? "fener.png"
                      : "")
                  }
                  style={styles.miniLogo}
                  contentFit="contain"
                />
                <Ionicons
                  name="chevron-forward"
                  size={14}
                  color={theme.secondaryText}
                />
              </View>
            </View>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    marginTop: 14,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    marginBottom: 8,
  },
  hintText: {
    fontSize: 10,
    fontWeight: "600",
  },
  scrollContent: {
    paddingHorizontal: 16,
    gap: 10,
  },
  liveCard: {
    width: 300,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: Radius.md,
    borderWidth: 1.5,
  },
  cardTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 8,
  },
  compText: {
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
    flex: 1,
  },
  clockBadge: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  clockText: {
    fontSize: 10,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  scoreRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  teamSide: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  teamSideRight: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "flex-end",
    gap: 6,
  },
  miniLogo: {
    width: 22,
    height: 22,
  },
  teamLabel: {
    fontSize: 12,
    fontWeight: "700",
    flexShrink: 1,
  },
  teamLabelRight: {
    fontSize: 12,
    fontWeight: "700",
    textAlign: "right",
    flexShrink: 1,
  },
  scorePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  scoreText: {
    fontSize: 14,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
});
