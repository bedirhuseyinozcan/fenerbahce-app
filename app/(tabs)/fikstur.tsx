import MatchCard from "@/components/MatchCard";
import { LivePulseDot } from "@/components/ui/LivePulseDot";
import { RetryEmptyState } from "@/components/ui/RetryEmptyState";
import { MatchCardSkeleton } from "@/components/ui/Skeleton";
import { Radius } from "@/constants/theme";
import { useAppTheme } from "@/context/ThemeContext";
import { useMiniPlayerInset } from "@/hooks/useMiniPlayerInset";
import { useFixturesQuery } from "@/hooks/useSportsQueries";
import {
  invalidateFullFixturesCooldown,
  resolveMatchStatus,
} from "@/services/fixtureService";
import type { MatchData } from "@/types";
import { triggerSelectionHaptic } from "@/utils/haptics";
import { useRouter } from "expo-router";
import { useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const BRANCHES = ["Tümü", "Futbol", "Basketbol", "Voleybol"];
const BASKETBALL_SUBFILTERS: { key: string; label: string }[] = [
  { key: "all", label: "Tüm Ligler" },
  { key: "euroleague", label: "EuroLeague" },
  { key: "bsl", label: "BSL (Erkek)" },
  { key: "kbsl", label: "KBSL (Kadın)" },
];

export default function FiksturScreen() {
  const router = useRouter();
  const { theme, brand } = useAppTheme();
  const insets = useSafeAreaInsets();
  const miniPlayerInset = useMiniPlayerInset();

  const [selectedBranch, setSelectedBranch] = useState("Tümü");
  const [basketSubFilter, setBasketSubFilter] = useState("all");
  const [statusTab, setStatusTab] = useState<"upcoming" | "past">("upcoming");
  const [refreshing, setRefreshing] = useState(false);

  const { data: matches = [], isLoading, refetch } = useFixturesQuery();
  const loading = isLoading && matches.length === 0;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    invalidateFullFixturesCooldown();
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const matchesBranchAndSub = useCallback(
    (m: MatchData) => {
      if (selectedBranch !== "Tümü" && m.branch !== selectedBranch) return false;
      if (selectedBranch === "Basketbol" && basketSubFilter !== "all") {
        if (basketSubFilter === "euroleague") {
          return m.id.startsWith("el-") || m.leagueSlug === "euroleague";
        }
        return m.leagueSlug === basketSubFilter;
      }
      return true;
    },
    [selectedBranch, basketSubFilter],
  );

  const {
    hasLiveInSelectedBranch,
    upcomingMatches,
    pastMatches,
  } = useMemo(() => {
    let hasLive = false;
    const upcoming: MatchData[] = [];
    const past: MatchData[] = [];

    for (let i = 0; i < matches.length; i++) {
      const m = matches[i];
      if (!matchesBranchAndSub(m)) continue;
      const st = resolveMatchStatus(m);
      if (st === "live") {
        hasLive = true;
        upcoming.push(m);
      } else if (st === "upcoming") {
        upcoming.push(m);
      } else {
        past.push(m);
      }
    }

    return {
      hasLiveInSelectedBranch: hasLive,
      upcomingMatches: upcoming,
      pastMatches: past,
    };
  }, [matches, matchesBranchAndSub]);

  const upcomingCount = upcomingMatches.length;
  const pastCount = pastMatches.length;
  const filteredMatches =
    statusTab === "upcoming" ? upcomingMatches : pastMatches;

  const handleOpenMatch = useCallback(
    (matchId: string) => {
      router.push({ pathname: "/mac/[id]", params: { id: matchId } });
    },
    [router],
  );

  const renderMatchItem = useCallback(
    ({ item }: { item: MatchData }) => (
      <View style={styles.cardWrapper}>
        <MatchCard
          id={item.id}
          branch={item.branch}
          competition={item.competition}
          round={item.round}
          homeTeam={item.homeTeam}
          homeLogo={item.homeLogo}
          homeScore={item.homeScore}
          awayTeam={item.awayTeam}
          awayLogo={item.awayLogo}
          awayScore={item.awayScore}
          date={item.date}
          time={item.time}
          stadium={item.stadium}
          status={item.status}
          liveClock={item.liveClock}
          isFullWidth={true}
          onPressMatch={handleOpenMatch}
        />
      </View>
    ),
    [handleOpenMatch],
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.segmentContainer}>
        <View
          style={[
            styles.segmentWrapper,
            {
              backgroundColor: theme.cardBackground,
              borderColor: theme.border,
            },
          ]}
        >
          <TouchableOpacity
            style={[
              styles.segmentBtn,
              statusTab === "upcoming" && {
                backgroundColor: brand.navy,
              },
            ]}
            onPress={() => {
              triggerSelectionHaptic();
              setStatusTab("upcoming");
            }}
            activeOpacity={0.8}
          >
            <View style={styles.segmentLabelRow}>
              {hasLiveInSelectedBranch && <LivePulseDot size={6} />}
              <Text
                style={[
                  styles.segmentText,
                  {
                    color:
                      statusTab === "upcoming"
                        ? brand.yellow
                        : theme.secondaryText,
                  },
                  statusTab === "upcoming" && { fontWeight: "bold" },
                ]}
              >
                {hasLiveInSelectedBranch ? "Canlı & Gelecek" : "⏳ Gelecek"} (
                {upcomingCount})
              </Text>
            </View>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.segmentBtn,
              statusTab === "past" && { backgroundColor: brand.navy },
            ]}
            onPress={() => {
              triggerSelectionHaptic();
              setStatusTab("past");
            }}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.segmentText,
                {
                  color:
                    statusTab === "past" ? brand.yellow : theme.secondaryText,
                },
                statusTab === "past" && { fontWeight: "bold" },
              ]}
            >
              🏆 Sonuçlar ({pastCount})
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.filterContainer}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={BRANCHES}
          keyExtractor={(item) => item}
          renderItem={({ item }) => {
            const isActive = selectedBranch === item;
            return (
              <TouchableOpacity
                style={[
                  styles.filterButton,
                  {
                    backgroundColor: isActive
                      ? brand.yellow
                      : theme.cardBackground,
                    borderColor: isActive ? brand.yellow : theme.border,
                  },
                ]}
                onPress={() => {
                  triggerSelectionHaptic();
                  setSelectedBranch(item);
                  if (item !== "Basketbol") setBasketSubFilter("all");
                }}
              >
                <Text
                  style={[
                    styles.filterText,
                    { color: isActive ? brand.navy : theme.text },
                    isActive && { fontWeight: "bold" },
                  ]}
                >
                  {item === "Futbol"
                    ? "⚽ "
                    : item === "Basketbol"
                      ? "🏀 "
                      : item === "Voleybol"
                        ? "🏐 "
                        : ""}
                  {item}
                </Text>
              </TouchableOpacity>
            );
          }}
          contentContainerStyle={{ paddingHorizontal: 16 }}
        />
      </View>

      {selectedBranch === "Basketbol" && (
        <View style={styles.subFilterContainer}>
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={BASKETBALL_SUBFILTERS}
            keyExtractor={(item) => item.key}
            contentContainerStyle={{ paddingHorizontal: 16 }}
            renderItem={({ item }) => {
              const isActive = basketSubFilter === item.key;
              return (
                <TouchableOpacity
                  style={[
                    styles.subFilterPill,
                    {
                      backgroundColor: isActive
                        ? brand.navy
                        : theme.surfaceSubtle,
                      borderColor: isActive ? brand.yellow : theme.border,
                    },
                  ]}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setBasketSubFilter(item.key);
                  }}
                >
                  <Text
                    style={[
                      styles.subFilterText,
                      {
                        color: isActive ? brand.yellow : theme.secondaryText,
                      },
                    ]}
                  >
                    {item.label}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        </View>
      )}

      {loading ? (
        <View style={styles.skeletonList}>
          <MatchCardSkeleton fullWidth />
          <MatchCardSkeleton fullWidth />
          <MatchCardSkeleton fullWidth />
        </View>
      ) : (
        <FlatList
          data={filteredMatches}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContent,
            { paddingBottom: insets.bottom + 20 + miniPlayerInset },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={8}
          maxToRenderPerBatch={6}
          updateCellsBatchingPeriod={50}
          windowSize={7}
          removeClippedSubviews={Platform.OS === "android"}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              tintColor={theme.accent}
              colors={[brand.navy, brand.yellow]}
            />
          }
          renderItem={renderMatchItem}
          ListEmptyComponent={
            <RetryEmptyState
              icon="calendar-outline"
              message={
                statusTab === "upcoming"
                  ? "Bu branşta planlanmış gelecek maç bulunamadı."
                  : "Bu branşta kayıtlı bitmiş maç bulunamadı."
              }
              onRetry={onRefresh}
            />
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  segmentContainer: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 4,
  },
  segmentWrapper: {
    flexDirection: "row",
    borderRadius: Radius.md,
    borderWidth: 1,
    padding: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: Radius.sm,
    alignItems: "center",
    justifyContent: "center",
  },
  segmentLabelRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  segmentText: {
    fontSize: 13,
  },
  filterContainer: {
    paddingVertical: 10,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 7,
    borderRadius: 20,
    borderWidth: 1,
    marginRight: 8,
  },
  filterText: {
    fontSize: 13,
  },
  subFilterContainer: {
    paddingBottom: 8,
  },
  subFilterPill: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
    marginRight: 8,
  },
  subFilterText: {
    fontSize: 11,
    fontWeight: "700",
  },
  skeletonList: {
    paddingHorizontal: 16,
    gap: 4,
  },
  listContent: {
    paddingTop: 4,
    alignItems: "center",
  },
  cardWrapper: {
    width: "100%",
    paddingHorizontal: 16,
    alignItems: "center",
    marginBottom: 6,
  },
  emptyContainer: {
    padding: 48,
    alignItems: "center",
  },
  emptyText: {
    fontSize: 14,
    textAlign: "center",
  },
});
