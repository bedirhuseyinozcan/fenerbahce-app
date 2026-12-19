import { useAppTheme } from "@/context/ThemeContext";
import type { Lineup, Player } from "@/types";
import MaterialCommunityIcons from "@expo/vector-icons/MaterialCommunityIcons";
import { useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

interface SoccerPitchProps {
  lineup: Lineup;
  teamName: string;
  isFenerbahce?: boolean;
  branch?: string;
}

const PITCH_HEIGHT = 440;

export default function SoccerPitch({
  lineup,
  isFenerbahce = true,
  branch = "Futbol",
}: SoccerPitchProps) {
  const { width } = useWindowDimensions();
  const { theme, brand } = useAppTheme();
  const pitchWidth = Math.min(Math.max(width - 32, 260), 460);
  const [selectedPlayer, setSelectedPlayer] = useState<Player | null>(null);

  const isBasketball = branch === "Basketbol";
  const isVolleyball = branch === "Voleybol";

  return (
    <View style={styles.wrapper}>
      <View style={[styles.pitchHeader, { width: pitchWidth }]}>
        <View
          style={[
            styles.formationBadge,
            { backgroundColor: brand.navy, borderColor: brand.yellow },
          ]}
        >
          <Text style={[styles.formationText, { color: brand.yellow }]}>
            {isBasketball
              ? "İlk 5"
              : isVolleyball
                ? "İlk 6"
                : `Formasyon: ${lineup.formation}`}
          </Text>
        </View>
        {lineup.coach ? (
          <Text style={[styles.coachText, { color: theme.secondaryText }]}>
            {isBasketball || isVolleyball ? "Baş Antrenör: " : "T.D.: "}
            {lineup.coach}
          </Text>
        ) : null}
      </View>

      {selectedPlayer && (
        <View
          style={[
            styles.selectedBanner,
            { width: pitchWidth, backgroundColor: "rgba(7, 33, 70, 0.95)" },
          ]}
        >
          <Text style={[styles.selectedBannerText, { color: brand.yellow }]}>
            #{selectedPlayer.number} {selectedPlayer.name} (
            {selectedPlayer.position})
            {typeof selectedPlayer.goals === "number" &&
            selectedPlayer.goals > 0
              ? isBasketball
                ? ` • 🏀 ${selectedPlayer.goals} Sayı`
                : ` • ⚽ ${selectedPlayer.goals} Gol`
              : ""}
            {typeof selectedPlayer.assists === "number" &&
            selectedPlayer.assists > 0
              ? isBasketball
                ? ` • 🎯 ${selectedPlayer.assists} Asist`
                : ` • 👟 ${selectedPlayer.assists} Asist`
              : ""}
          </Text>
        </View>
      )}

      <View
        style={[
          styles.pitchContainer,
          { width: pitchWidth, height: PITCH_HEIGHT },
        ]}
      >
        <View style={styles.stripesContainer}>
          {[...Array(6)].map((_, i) => (
            <View
              key={i}
              style={[
                styles.stripe,
                {
                  backgroundColor: isBasketball
                    ? i % 2 === 0
                      ? "#C1894D"
                      : "#B47C42"
                    : isVolleyball
                      ? i % 2 === 0
                        ? "#1E88E5"
                        : "#1976D2"
                      : i % 2 === 0
                        ? "#1b5e20"
                        : "#226a27",
                },
              ]}
            />
          ))}
        </View>

        <View style={styles.pitchBorder}>
          {!isBasketball && !isVolleyball && (
            <>
              <View style={styles.topPenaltyBox} />
              <View style={styles.topGoalBox} />
              <View style={styles.topPenaltyArc} />
              <View style={styles.halfwayLine} />
              <View style={styles.centerCircle} />
              <View style={styles.centerSpot} />
              <View style={styles.bottomPenaltyArc} />
              <View style={styles.bottomPenaltyBox} />
              <View style={styles.bottomGoalBox} />
            </>
          )}

          {isBasketball && (
            <>
              <View style={styles.halfwayLine} />
              <View style={styles.centerCircle} />
              <View style={styles.bballTopKey} />
              <View style={styles.bballTopArc} />
              <View style={styles.bballBottomKey} />
              <View style={styles.bballBottomArc} />
            </>
          )}

          {isVolleyball && (
            <>
              <View
                style={[
                  styles.halfwayLine,
                  { height: 3, backgroundColor: "#FFD54F" },
                ]}
              />
              <View style={styles.vballAttackLineTop} />
              <View style={styles.vballAttackLineBottom} />
            </>
          )}

          {lineup.startingXI.map((player) => {
            const isSelected = selectedPlayer?.id === player.id;
            const hasGoals =
              typeof player.goals === "number" && player.goals > 0;
            const hasAssists =
              typeof player.assists === "number" && player.assists > 0;
            const hasBadges = hasGoals || hasAssists;

            return (
              <TouchableOpacity
                key={player.id}
                activeOpacity={0.8}
                onPress={() => setSelectedPlayer(player)}
                style={[
                  styles.playerWrapper,
                  {
                    left: `${player.gridPosition.x}%`,
                    top: `${player.gridPosition.y}%`,
                  },
                ]}
              >
                {hasBadges ? (
                  <View style={styles.eventBadgesRow}>
                    {hasGoals ? (
                      <View style={styles.goalBadge}>
                        <Text style={styles.badgeEmoji}>
                          {isBasketball ? "🏀" : "⚽"}
                        </Text>
                        {isBasketball || player.goals! > 1 ? (
                          <Text style={styles.badgeCountText}>
                            {player.goals}
                          </Text>
                        ) : null}
                      </View>
                    ) : null}
                    {hasAssists ? (
                      <View style={styles.assistBadge}>
                        {isBasketball ? (
                          <Text style={styles.badgeCountText}>
                            A{player.assists}
                          </Text>
                        ) : (
                          <>
                            <MaterialCommunityIcons
                              name="shoe-cleat"
                              size={11}
                              color={brand.navy}
                            />
                            {player.assists! > 1 ? (
                              <Text style={styles.badgeCountText}>
                                {player.assists}
                              </Text>
                            ) : null}
                          </>
                        )}
                      </View>
                    ) : null}
                  </View>
                ) : null}

                <View
                  style={[
                    styles.playerCircle,
                    {
                      backgroundColor: isFenerbahce
                        ? isSelected
                          ? brand.yellow
                          : brand.navy
                        : isSelected
                          ? "#E53935"
                          : "#37474F",
                      borderColor: isFenerbahce ? brand.yellow : "#FFFFFF",
                      borderWidth: isSelected ? 2.5 : 1.5,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.playerNumber,
                      {
                        color: isFenerbahce
                          ? isSelected
                            ? brand.navy
                            : brand.yellow
                          : "#FFFFFF",
                      },
                    ]}
                  >
                    {player.number}
                  </Text>
                </View>

                <View style={styles.playerNamePill}>
                  <Text style={styles.playerNameText} numberOfLines={1}>
                    {player.name.split(" ").slice(-1)[0]}
                  </Text>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginVertical: 12,
    alignItems: "center",
  },
  pitchHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  formationBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
  },
  formationText: {
    fontSize: 12,
    fontWeight: "bold",
  },
  coachText: {
    fontSize: 12,
    fontWeight: "600",
  },
  selectedBanner: {
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 6,
    marginBottom: 8,
    alignItems: "center",
  },
  selectedBannerText: {
    fontSize: 13,
    fontWeight: "bold",
  },
  pitchContainer: {
    borderRadius: 12,
    overflow: "hidden",
    position: "relative",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 8,
    elevation: 6,
  },
  stripesContainer: {
    ...StyleSheet.absoluteFill,
    flexDirection: "column",
  },
  stripe: {
    flex: 1,
  },
  pitchBorder: {
    ...StyleSheet.absoluteFill,
    margin: 8,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  halfwayLine: {
    position: "absolute",
    top: "50%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255, 255, 255, 0.65)",
  },
  centerCircle: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 80,
    height: 80,
    marginLeft: -40,
    marginTop: -40,
    borderRadius: 40,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  centerSpot: {
    position: "absolute",
    top: "50%",
    left: "50%",
    width: 6,
    height: 6,
    marginLeft: -3,
    marginTop: -3,
    borderRadius: 3,
    backgroundColor: "rgba(255, 255, 255, 0.8)",
  },
  bottomPenaltyBox: {
    position: "absolute",
    bottom: 0,
    left: "22%",
    right: "22%",
    height: 65,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  bottomGoalBox: {
    position: "absolute",
    bottom: 0,
    left: "35%",
    right: "35%",
    height: 25,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  bottomPenaltyArc: {
    position: "absolute",
    bottom: 50,
    left: "50%",
    marginLeft: -25,
    width: 50,
    height: 30,
    borderRadius: 25,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  topPenaltyBox: {
    position: "absolute",
    top: 0,
    left: "22%",
    right: "22%",
    height: 65,
    borderWidth: 1.5,
    borderTopWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  topGoalBox: {
    position: "absolute",
    top: 0,
    left: "35%",
    right: "35%",
    height: 25,
    borderWidth: 1.5,
    borderTopWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  topPenaltyArc: {
    position: "absolute",
    top: 50,
    left: "50%",
    marginLeft: -25,
    width: 50,
    height: 30,
    borderRadius: 25,
    borderWidth: 1.5,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  bballTopKey: {
    position: "absolute",
    top: 0,
    left: "32%",
    right: "32%",
    height: 80,
    borderWidth: 1.5,
    borderTopWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  bballTopArc: {
    position: "absolute",
    top: -20,
    left: "12%",
    right: "12%",
    height: 140,
    borderRadius: 80,
    borderWidth: 1.5,
    borderTopWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  bballBottomKey: {
    position: "absolute",
    bottom: 0,
    left: "32%",
    right: "32%",
    height: 80,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
    backgroundColor: "rgba(255, 255, 255, 0.08)",
  },
  bballBottomArc: {
    position: "absolute",
    bottom: -20,
    left: "12%",
    right: "12%",
    height: 140,
    borderRadius: 80,
    borderWidth: 1.5,
    borderBottomWidth: 0,
    borderColor: "rgba(255, 255, 255, 0.65)",
  },
  vballAttackLineTop: {
    position: "absolute",
    top: "33%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255, 255, 255, 0.5)",
  },
  vballAttackLineBottom: {
    position: "absolute",
    bottom: "33%",
    left: 0,
    right: 0,
    height: 1.5,
    backgroundColor: "rgba(255, 255, 255, 0.5)",
  },
  playerWrapper: {
    position: "absolute",
    alignItems: "center",
    justifyContent: "center",
    transform: [{ translateX: -24 }, { translateY: -20 }],
    width: 48,
  },
  playerCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 3,
    elevation: 4,
  },
  playerNumber: {
    fontSize: 13,
    fontWeight: "bold",
  },
  playerNamePill: {
    backgroundColor: "rgba(0, 0, 0, 0.72)",
    paddingHorizontal: 4,
    paddingVertical: 1,
    borderRadius: 4,
    marginTop: 2,
    maxWidth: 55,
  },
  playerNameText: {
    color: "#FFFFFF",
    fontSize: 9,
    fontWeight: "bold",
    textAlign: "center",
  },
  eventBadgesRow: {
    position: "absolute",
    top: -14,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 3,
    zIndex: 10,
  },
  goalBadge: {
    backgroundColor: "rgba(255, 255, 255, 0.95)",
    borderRadius: 8,
    paddingHorizontal: 3,
    paddingVertical: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 1.5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 2,
    elevation: 4,
    borderWidth: 0.5,
    borderColor: "#DDD",
  },
  assistBadge: {
    backgroundColor: "#FFD700",
    borderRadius: 8,
    paddingHorizontal: 3,
    paddingVertical: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 1.5,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.35,
    shadowRadius: 2,
    elevation: 4,
    borderWidth: 0.5,
    borderColor: "#E6C200",
  },
  badgeEmoji: {
    fontSize: 9,
    lineHeight: 11,
  },
  badgeCountText: {
    fontSize: 9,
    fontWeight: "800",
    color: "#072146",
    lineHeight: 11,
  },
});
