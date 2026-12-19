import CloudinaryImage from "@/components/CloudinaryImage";
import { LivePill, LivePulseDot } from "@/components/ui/LivePulseDot";
import { HeroSkeleton } from "@/components/ui/Skeleton";
import { useAppTheme } from "@/context/ThemeContext";
import {
  isSameIstanbulCalendarDay,
  resolveMatchStatus,
} from "@/services/fixtureService";
import type { MatchWeatherInfo } from "@/services/weatherService";
import type { MatchData, MatchStatus } from "@/types";
import { triggerSelectionHaptic } from "@/utils/haptics";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useIsFocused } from "expo-router";
import { memo, useEffect, useMemo, useState } from "react";
import {
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

type HeroBranch = "Futbol" | "Basketbol" | "Voleybol";

interface CountdownTime {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isPast: boolean;
}

function calculateTimeLeft(rawDate?: string): CountdownTime {
  if (!rawDate) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true };
  }
  const targetTime = new Date(rawDate).getTime();
  const diff = targetTime - Date.now();
  if (Number.isNaN(diff) || diff <= 0) {
    return { days: 0, hours: 0, minutes: 0, seconds: 0, isPast: true };
  }

  return {
    days: Math.floor(diff / (1000 * 60 * 60 * 24)),
    hours: Math.floor((diff / (1000 * 60 * 60)) % 24),
    minutes: Math.floor((diff / 1000 / 60) % 60),
    seconds: Math.floor((diff / 1000) % 60),
    isPast: false,
  };
}

const HeroMatchStatusBanner = memo(function HeroMatchStatusBanner({
  rawDate,
  status,
  liveClock,
  homeScore,
  awayScore,
}: {
  rawDate?: string;
  status: MatchStatus;
  liveClock?: string;
  homeScore?: string | null;
  awayScore?: string | null;
}) {
  const isFocused = useIsFocused();
  const [countdown, setCountdown] = useState<CountdownTime>(() =>
    calculateTimeLeft(rawDate),
  );

  useEffect(() => {
    setCountdown(calculateTimeLeft(rawDate));
    if (!isFocused || !rawDate || status === "live" || status === "finished") {
      return;
    }

    const interval = setInterval(() => {
      setCountdown(calculateTimeLeft(rawDate));
    }, 1000);
    return () => clearInterval(interval);
  }, [isFocused, rawDate, status]);

  const isSameDay = useMemo(
    () => isSameIstanbulCalendarDay(rawDate),
    [rawDate],
  );

  if (status === "live") {
    return (
      <View style={styles.liveBannerWrap}>
        <LivePill
          label={`CANLI OYNANIYOR${liveClock ? ` • ${liveClock}` : ""}`}
        />
      </View>
    );
  }

  if (!countdown.isPast) {
    return (
      <View style={styles.countdownContainer}>
        <Text style={styles.countdownTitle}>⚡ BAŞLAMASINA KALAN SÜRE</Text>
        <View style={styles.countdownRow}>
          <View style={styles.countdownBox}>
            <Text style={[styles.countdownNumber, styles.tabularNumbers]}>
              {String(countdown.days).padStart(2, "0")}
            </Text>
            <Text style={styles.countdownLabel}>GÜN</Text>
          </View>
          <Text style={styles.countdownColon}>:</Text>
          <View style={styles.countdownBox}>
            <Text style={[styles.countdownNumber, styles.tabularNumbers]}>
              {String(countdown.hours).padStart(2, "0")}
            </Text>
            <Text style={styles.countdownLabel}>SAAT</Text>
          </View>
          <Text style={styles.countdownColon}>:</Text>
          <View style={styles.countdownBox}>
            <Text style={[styles.countdownNumber, styles.tabularNumbers]}>
              {String(countdown.minutes).padStart(2, "0")}
            </Text>
            <Text style={styles.countdownLabel}>DAKİKA</Text>
          </View>
          <Text style={styles.countdownColon}>:</Text>
          <View style={styles.countdownBox}>
            <Text style={[styles.countdownNumber, styles.tabularNumbers]}>
              {String(countdown.seconds).padStart(2, "0")}
            </Text>
            <Text style={styles.countdownLabel}>SANİYE</Text>
          </View>
        </View>
      </View>
    );
  }

  if (status === "finished") {
    return (
      <View style={styles.matchDayBanner}>
        <Text style={styles.matchDayBannerText}>
          🏁 MAÇ SONUCU: {homeScore} - {awayScore}
        </Text>
      </View>
    );
  }

  if (isSameDay) {
    return (
      <View style={styles.matchDayBanner}>
        <Text style={styles.matchDayBannerText}>🔥 BUGÜN MAÇ GÜNÜ! 🔥</Text>
      </View>
    );
  }

  return null;
});

interface HomeMatchHeroProps {
  nextMatch: MatchData | null;
  allFixtures: MatchData[];
  selectedBranch: HeroBranch;
  onSelectBranch: (branch: HeroBranch) => void;
  showWeather: boolean;
  weather?: MatchWeatherInfo | null;
  loading: boolean;
  topInset: number;
  onOpenMatchDetail: (matchId: string) => void;
  onOpenAllFixtures: () => void;
}

export const HomeMatchHero = memo(function HomeMatchHero({
  nextMatch,
  allFixtures,
  selectedBranch,
  onSelectBranch,
  showWeather,
  weather,
  loading,
  topInset,
  onOpenMatchDetail,
  onOpenAllFixtures,
}: HomeMatchHeroProps) {
  const { brand } = useAppTheme();

  const liveByBranch = useMemo(() => {
    const set = new Set<string>();
    allFixtures.forEach((m) => {
      if (resolveMatchStatus(m) === "live") {
        set.add(m.branch);
      }
    });
    return set;
  }, [allFixtures]);

  if (!nextMatch) {
    return (
      <View
        style={[
          styles.heroContainer,
          {
            paddingTop: topInset,
            backgroundColor: brand.navy,
            justifyContent: "center",
            alignItems: "center",
          },
        ]}
      >
        {loading ? (
          <HeroSkeleton />
        ) : (
          <Text style={{ color: brand.white }}>
            Sıradaki maç bilgisi bekleniyor...
          </Text>
        )}
      </View>
    );
  }

  const nextMatchStatus = resolveMatchStatus(nextMatch);

  return (
    <View
      style={[
        styles.heroContainer,
        { paddingTop: topInset, backgroundColor: brand.navy },
      ]}
    >
      <Image
        source={{
          uri: "https://media.fenerbahce.org/getmedia/5c3702c2-d352-45e3-b09e-7341857c50be/stad.jpg",
        }}
        style={styles.heroImage}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={120}
      />
      <LinearGradient
        colors={["rgba(4, 21, 46, 0.72)", "rgba(7, 33, 70, 0.96)"]}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.heroContent}>
        <View style={styles.heroBranchBar}>
          {(["Futbol", "Basketbol", "Voleybol"] as const).map((branch) => {
            const isSelected = selectedBranch === branch;
            const hasLive = liveByBranch.has(branch);
            const emoji =
              branch === "Futbol"
                ? "⚽"
                : branch === "Basketbol"
                  ? "🏀"
                  : "🏐";
            return (
              <TouchableOpacity
                key={branch}
                style={[
                  styles.heroBranchTab,
                  isSelected && { backgroundColor: brand.yellow },
                ]}
                onPress={() => {
                  triggerSelectionHaptic();
                  onSelectBranch(branch);
                }}
                activeOpacity={0.8}
              >
                <View style={styles.branchTabInner}>
                  <Text
                    style={[
                      styles.heroBranchTabText,
                      isSelected && { color: brand.navy, fontWeight: "800" },
                    ]}
                  >
                    {emoji} {branch}
                  </Text>
                  {hasLive && <LivePulseDot color={brand.liveRed} size={6} />}
                </View>
              </TouchableOpacity>
            );
          })}
        </View>

        <View style={styles.heroBadge}>
          <Text style={styles.heroBadgeText} numberOfLines={1}>
            {nextMatch.competition}{" "}
            {nextMatch.round ? `• ${nextMatch.round}` : ""}
          </Text>
        </View>

        <View style={styles.heroMatchRow}>
          <View style={styles.heroTeam}>
            <View style={styles.logoHalo}>
              <CloudinaryImage
                publicId={
                  nextMatch.homeLogo ||
                  (nextMatch.homeTeam.toLowerCase().includes("fenerbah")
                    ? "fener.png"
                    : "")
                }
                style={styles.heroLogo}
                contentFit="contain"
              />
            </View>
            <Text style={styles.heroTeamName} numberOfLines={2}>
              {nextMatch.homeTeam}
            </Text>
          </View>

          <View style={styles.heroScoreBoard}>
            {nextMatchStatus === "live" || nextMatchStatus === "finished" ? (
              <>
                <Text style={styles.heroDate}>{nextMatch.date}</Text>
                <Text
                  style={[
                    styles.heroTime,
                    styles.tabularNumbers,
                    nextMatchStatus === "live" && { color: "#FFFFFF" },
                  ]}
                >
                  {nextMatch.homeScore ?? "0"} - {nextMatch.awayScore ?? "0"}
                </Text>
              </>
            ) : (
              <>
                <Text style={styles.heroDate}>{nextMatch.date}</Text>
                <Text style={[styles.heroTime, styles.tabularNumbers]}>
                  {nextMatch.time}
                </Text>
              </>
            )}
            <Text style={styles.heroStadium} numberOfLines={1}>
              📍 {nextMatch.stadium}
            </Text>
            {showWeather && weather && (
              <Text style={styles.heroWeatherText}>
                {weather.emoji} Kadıköy {weather.temperatureC}°C •{" "}
                {weather.conditionLabel}
              </Text>
            )}
          </View>

          <View style={styles.heroTeam}>
            <View style={styles.logoHalo}>
              <CloudinaryImage
                publicId={
                  nextMatch.awayLogo ||
                  (nextMatch.awayTeam.toLowerCase().includes("fenerbah")
                    ? "fener.png"
                    : "")
                }
                style={styles.heroLogo}
                contentFit="contain"
              />
            </View>
            <Text style={styles.heroTeamName} numberOfLines={2}>
              {nextMatch.awayTeam}
            </Text>
          </View>
        </View>

        <HeroMatchStatusBanner
          rawDate={nextMatch.rawDate}
          status={nextMatchStatus}
          liveClock={nextMatch.liveClock}
          homeScore={nextMatch.homeScore}
          awayScore={nextMatch.awayScore}
        />

        <View style={styles.heroButtonsRow}>
          <TouchableOpacity
            style={styles.heroActionBtn}
            onPress={() => onOpenMatchDetail(nextMatch.id)}
            activeOpacity={0.85}
          >
            <Text style={styles.heroActionBtnText}>
              {nextMatchStatus === "live" ? "Canlı Maç Merkezi" : "Maç Detayı"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.heroSecondaryBtn}
            onPress={onOpenAllFixtures}
            activeOpacity={0.85}
          >
            <Text style={styles.heroSecondaryBtnText}>Tüm Fikstür</Text>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  tabularNumbers: {
    fontVariant: ["tabular-nums"],
  },
  heroContainer: {
    width: "100%",
    minHeight: 334,
    position: "relative",
    paddingBottom: 20,
  },
  heroImage: {
    ...StyleSheet.absoluteFill,
    width: "100%",
    height: "100%",
  },
  heroContent: {
    paddingHorizontal: 16,
    paddingTop: 12,
    alignItems: "center",
    width: "100%",
  },
  heroBranchBar: {
    flexDirection: "row",
    backgroundColor: "rgba(0, 0, 0, 0.42)",
    borderRadius: 22,
    padding: 3,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.12)",
  },
  heroBranchTab: {
    paddingHorizontal: 13,
    paddingVertical: 6,
    borderRadius: 18,
  },
  branchTabInner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
  },
  heroBranchTabText: {
    color: "rgba(255, 255, 255, 0.82)",
    fontSize: 12,
    fontWeight: "600",
  },
  heroBadge: {
    backgroundColor: "rgba(255, 237, 0, 0.16)",
    borderWidth: 1,
    borderColor: "rgba(255, 237, 0, 0.7)",
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 999,
    marginBottom: 12,
    maxWidth: "92%",
  },
  heroBadgeText: {
    color: "#FFED00",
    fontSize: 11,
    fontWeight: "800",
  },
  heroMatchRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    width: "100%",
    paddingHorizontal: 6,
  },
  heroTeam: {
    alignItems: "center",
    flex: 1,
  },
  logoHalo: {
    width: 62,
    height: 62,
    borderRadius: 31,
    backgroundColor: "rgba(255, 255, 255, 0.1)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.16)",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 6,
  },
  heroLogo: {
    width: 48,
    height: 48,
  },
  heroTeamName: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
    textAlign: "center",
  },
  heroScoreBoard: {
    alignItems: "center",
    justifyContent: "center",
    flex: 1.25,
  },
  heroDate: {
    color: "#FFFFFF",
    fontSize: 11,
    opacity: 0.85,
    marginBottom: 2,
    textAlign: "center",
  },
  heroTime: {
    color: "#FFED00",
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 1,
  },
  heroStadium: {
    color: "#FFFFFF",
    fontSize: 10,
    opacity: 0.8,
    marginTop: 3,
    textAlign: "center",
  },
  heroWeatherText: {
    color: "#FFED00",
    fontSize: 10,
    fontWeight: "700",
    marginTop: 4,
  },
  liveBannerWrap: {
    marginTop: 12,
    alignItems: "center",
  },
  countdownContainer: {
    marginTop: 12,
    width: "100%",
    backgroundColor: "rgba(0, 0, 0, 0.42)",
    borderRadius: 14,
    paddingVertical: 9,
    paddingHorizontal: 12,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 237, 0, 0.28)",
  },
  countdownTitle: {
    color: "#FFED00",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 6,
  },
  countdownRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  countdownBox: {
    backgroundColor: "rgba(7, 33, 70, 0.92)",
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 8,
    minWidth: 46,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "rgba(255, 237, 0, 0.35)",
  },
  countdownNumber: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: "900",
  },
  countdownLabel: {
    color: "#FFED00",
    fontSize: 8,
    fontWeight: "bold",
    marginTop: 1,
  },
  countdownColon: {
    color: "#FFED00",
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 8,
  },
  matchDayBanner: {
    marginTop: 12,
    backgroundColor: "#FFED00",
    paddingVertical: 6,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  matchDayBannerText: {
    color: "#072146",
    fontSize: 12,
    fontWeight: "900",
    letterSpacing: 0.5,
  },
  heroButtonsRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
    width: "100%",
  },
  heroActionBtn: {
    flex: 1,
    backgroundColor: "#FFED00",
    paddingVertical: 10,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  heroActionBtnText: {
    color: "#072146",
    fontSize: 12,
    fontWeight: "800",
  },
  heroSecondaryBtn: {
    flex: 1,
    backgroundColor: "rgba(255, 255, 255, 0.14)",
    borderWidth: 1,
    borderColor: "rgba(255, 255, 255, 0.32)",
    paddingVertical: 10,
    borderRadius: 22,
    alignItems: "center",
    justifyContent: "center",
  },
  heroSecondaryBtnText: {
    color: "#FFFFFF",
    fontSize: 12,
    fontWeight: "700",
  },
});
