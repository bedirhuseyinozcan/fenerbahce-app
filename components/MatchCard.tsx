import CloudinaryImage from "@/components/CloudinaryImage";
import { LivePill } from "@/components/ui/LivePulseDot";
import { Radius } from "@/constants/theme";
import { useAppTheme } from "@/context/ThemeContext";
import { resolveMatchStatus } from "@/services/fixtureService";
import type { MatchStatus } from "@/types";
import { memo, useCallback } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface MatchCardProps {
  id?: string;
  homeTeam: string;
  homeLogo?: string;
  homeScore?: string | null;
  awayTeam: string;
  awayLogo?: string;
  awayScore?: string | null;
  date: string;
  time: string;
  stadium: string;
  competition: string;
  round?: string;
  branch?: string;
  status?: MatchStatus;
  liveClock?: string;
  isFullWidth?: boolean;
  onPress?: () => void;
  onPressMatch?: (matchId: string) => void;
}

const MatchCard = memo(function MatchCard({
  id,
  homeTeam,
  homeLogo,
  homeScore,
  awayTeam,
  awayLogo,
  awayScore,
  date,
  time,
  stadium,
  competition,
  round,
  branch = "Futbol",
  status,
  liveClock,
  isFullWidth = false,
  onPress,
  onPressMatch,
}: MatchCardProps) {
  const { theme, brand } = useAppTheme();

  const resolvedStatus = resolveMatchStatus({ status, homeScore, awayScore });
  const isLive = resolvedStatus === "live";
  const hasScore =
    isLive ||
    resolvedStatus === "finished" ||
    (homeScore != null && awayScore != null);

  const isPressable = Boolean(onPress || (onPressMatch && id));
  const handlePress = useCallback(() => {
    if (onPress) {
      onPress();
    } else if (onPressMatch && id) {
      onPressMatch(id);
    }
  }, [id, onPress, onPressMatch]);

  return (
    <TouchableOpacity
      activeOpacity={isPressable ? 0.85 : 1}
      onPress={isPressable ? handlePress : undefined}
      disabled={!isPressable}
      style={[
        styles.card,
        {
          backgroundColor: theme.cardBackground,
          width: isFullWidth ? "100%" : 288,
          marginRight: isFullWidth ? 0 : 14,
          borderColor: isLive ? brand.liveRed : theme.border,
          borderWidth: isLive ? 1.5 : 1,
        },
      ]}
    >
      <View style={[styles.topBar, { borderBottomColor: theme.divider }]}>
        <View style={styles.topLeft}>
          <Text
            style={[styles.branchText, { color: theme.accent }]}
            numberOfLines={1}
          >
            {branch}
          </Text>
          {isLive && <LivePill label={liveClock || "CANLI"} compact />}
        </View>
        <Text
          style={[styles.competitionText, { color: theme.secondaryText }]}
          numberOfLines={1}
        >
          {competition} {round ? `• ${round}` : ""}
        </Text>
      </View>

      <View style={styles.matchRow}>
        <View style={styles.teamContainer}>
          {homeLogo ? (
            <CloudinaryImage
              publicId={homeLogo}
              style={styles.logo}
              contentFit="contain"
            />
          ) : (
            <View
              style={[
                styles.logoPlaceholder,
                { backgroundColor: theme.placeholder },
              ]}
            />
          )}
          <Text
            style={[styles.teamName, { color: theme.text }]}
            numberOfLines={2}
          >
            {homeTeam}
          </Text>
        </View>

        <View style={styles.matchInfo}>
          {hasScore ? (
            <View
              style={[
                styles.scoreChip,
                {
                  backgroundColor: isLive
                    ? `${brand.liveRed}18`
                    : theme.surfaceSubtle,
                },
              ]}
            >
              <Text
                style={[
                  styles.scoreValueText,
                  styles.tabularNumbers,
                  { color: isLive ? brand.liveRed : theme.text },
                ]}
                numberOfLines={1}
              >
                {homeScore ?? "0"} - {awayScore ?? "0"}
              </Text>
            </View>
          ) : (
            <>
              <Text
                style={[styles.dateText, { color: theme.secondaryText }]}
                numberOfLines={2}
              >
                {date}
              </Text>
              <Text
                style={[
                  styles.timeText,
                  styles.tabularNumbers,
                  { color: theme.accent },
                ]}
                numberOfLines={1}
              >
                {time}
              </Text>
            </>
          )}
          <Text
            style={[
              styles.stadiumText,
              { color: theme.secondaryText, marginTop: 5 },
            ]}
            numberOfLines={2}
          >
            {stadium}
          </Text>
        </View>

        <View style={styles.teamContainer}>
          {awayLogo ? (
            <CloudinaryImage
              publicId={awayLogo}
              style={styles.logo}
              contentFit="contain"
            />
          ) : (
            <View
              style={[
                styles.logoPlaceholder,
                { backgroundColor: theme.placeholder },
              ]}
            />
          )}
          <Text
            style={[styles.teamName, { color: theme.text }]}
            numberOfLines={2}
          >
            {awayTeam}
          </Text>
        </View>
      </View>
    </TouchableOpacity>
  );
});

export default MatchCard;

const styles = StyleSheet.create({
  card: {
    borderRadius: Radius.md,
    padding: 13,
    marginVertical: 6,
    flexDirection: "column",
  },
  topBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderBottomWidth: 1,
    paddingBottom: 8,
    marginBottom: 12,
    gap: 8,
  },
  topLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  branchText: {
    fontSize: 11,
    fontWeight: "800",
    textTransform: "uppercase",
    flexShrink: 1,
  },
  competitionText: {
    fontSize: 11,
    fontWeight: "500",
    flexShrink: 1,
    textAlign: "right",
  },
  matchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    width: "100%",
  },
  teamContainer: {
    flex: 1,
    alignItems: "center",
    paddingHorizontal: 2,
  },
  logo: {
    width: 44,
    height: 44,
    marginBottom: 6,
  },
  logoPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 22,
    marginBottom: 6,
  },
  teamName: {
    fontSize: 11,
    fontWeight: "700",
    textAlign: "center",
  },
  matchInfo: {
    flex: 1.25,
    alignItems: "center",
    paddingHorizontal: 4,
  },
  scoreChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 10,
  },
  scoreValueText: {
    fontSize: 22,
    fontWeight: "900",
    letterSpacing: 1,
    textAlign: "center",
  },
  dateText: {
    fontSize: 10,
    fontWeight: "600",
    marginBottom: 2,
    textAlign: "center",
  },
  timeText: {
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 2,
    textAlign: "center",
  },
  tabularNumbers: {
    fontVariant: ["tabular-nums"],
  },
  stadiumText: {
    fontSize: 9,
    textAlign: "center",
    lineHeight: 12,
  },
});
