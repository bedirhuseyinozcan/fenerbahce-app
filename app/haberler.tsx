import { RetryEmptyState } from "@/components/ui/RetryEmptyState";
import { NewsCardSkeleton } from "@/components/ui/Skeleton";
import { Radius } from "@/constants/theme";
import { useAppTheme } from "@/context/ThemeContext";
import { useMiniPlayerInset } from "@/hooks/useMiniPlayerInset";
import { useNewsQuery } from "@/hooks/useSportsQueries";
import type { NewsData } from "@/types";
import { openInAppUrl } from "@/utils/browser";
import { triggerSelectionHaptic } from "@/utils/haptics";
import { Image } from "expo-image";
import { Stack } from "expo-router";
import { memo, useCallback, useMemo, useState } from "react";
import {
  FlatList,
  Platform,
  RefreshControl,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

const NEWS_CATEGORIES = [
  "TÜMÜ",
  "TRANSFER",
  "FUTBOL",
  "BASKETBOL",
  "VOLEYBOL",
  "KULÜP",
];

const NewsListCard = memo(function NewsListCard({ item }: { item: NewsData }) {
  const { theme } = useAppTheme();

  return (
    <TouchableOpacity
      style={[
        styles.newsCard,
        {
          backgroundColor: theme.cardBackground,
          borderColor: theme.border,
        },
      ]}
      onPress={() => openInAppUrl(item.link)}
      activeOpacity={0.78}
    >
      {item.image ? (
        <Image
          source={{ uri: item.image }}
          recyclingKey={item.image}
          style={styles.newsImage}
          contentFit="cover"
          cachePolicy="memory-disk"
          transition={0}
        />
      ) : (
        <View
          style={[styles.newsImage, { backgroundColor: theme.placeholder }]}
        />
      )}
      <View style={styles.newsContent}>
        <View style={styles.newsMetaTop}>
          <Text style={[styles.newsTag, { color: theme.accent }]}>
            {item.category}
          </Text>
          {item.source ? (
            <View
              style={[styles.sourceChip, { backgroundColor: theme.badgeBg }]}
            >
              <Text style={[styles.sourceChipText, { color: theme.badgeText }]}>
                {item.source}
              </Text>
            </View>
          ) : null}
        </View>
        <Text
          style={[styles.newsTitle, { color: theme.text }]}
          numberOfLines={2}
        >
          {item.title}
        </Text>
        <Text style={[styles.newsDate, { color: theme.secondaryText }]}>
          {item.date}
        </Text>
      </View>
    </TouchableOpacity>
  );
});

export default function HaberlerScreen() {
  const { theme, brand } = useAppTheme();
  const miniPlayerInset = useMiniPlayerInset();
  const [selectedCategory, setSelectedCategory] = useState("TÜMÜ");
  const [selectedSource, setSelectedSource] = useState("TÜMÜ");
  const [refreshing, setRefreshing] = useState(false);

  const { data: news = [], isLoading, refetch } = useNewsQuery();
  const loading = isLoading && news.length === 0;

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await refetch();
    } finally {
      setRefreshing(false);
    }
  }, [refetch]);

  const availableSources = useMemo(() => {
    const set = new Set<string>();
    news.forEach((n) => {
      if (n.source) set.add(n.source);
    });
    return ["TÜMÜ", ...Array.from(set)];
  }, [news]);

  const filteredNews = useMemo(() => {
    return news.filter((item) => {
      const catOk =
        selectedCategory === "TÜMÜ" ||
        item.category.toUpperCase().includes(selectedCategory);
      const srcOk =
        selectedSource === "TÜMÜ" || item.source === selectedSource;
      return catOk && srcOk;
    });
  }, [news, selectedCategory, selectedSource]);

  const renderNewsItem = useCallback(
    ({ item }: { item: NewsData }) => <NewsListCard item={item} />,
    [],
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <Stack.Screen
        options={{
          title: "Kulüp & Transfer Haberleri",
          headerStyle: { backgroundColor: brand.navy },
          headerTintColor: brand.yellow,
          headerBackTitle: "Geri",
        }}
      />

      <View style={[styles.filterRow, { borderBottomColor: theme.divider }]}>
        <FlatList
          horizontal
          showsHorizontalScrollIndicator={false}
          data={NEWS_CATEGORIES}
          keyExtractor={(item) => item}
          contentContainerStyle={{ paddingHorizontal: 16, paddingTop: 10, paddingBottom: 6 }}
          renderItem={({ item }) => {
            const isActive = selectedCategory === item;
            return (
              <TouchableOpacity
                style={[
                  styles.filterPill,
                  {
                    backgroundColor: isActive
                      ? brand.navy
                      : theme.cardBackground,
                    borderColor: isActive ? brand.yellow : theme.border,
                  },
                ]}
                onPress={() => {
                  triggerSelectionHaptic();
                  setSelectedCategory(item);
                }}
              >
                <Text
                  style={[
                    styles.filterPillText,
                    { color: isActive ? brand.yellow : theme.text },
                  ]}
                >
                  {item}
                </Text>
              </TouchableOpacity>
            );
          }}
        />
        {availableSources.length > 2 && (
          <FlatList
            horizontal
            showsHorizontalScrollIndicator={false}
            data={availableSources}
            keyExtractor={(item) => `src-${item}`}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 9 }}
            renderItem={({ item }) => {
              const isActive = selectedSource === item;
              return (
                <TouchableOpacity
                  style={[
                    styles.sourceFilterPill,
                    {
                      backgroundColor: isActive
                        ? brand.yellow
                        : theme.surfaceSubtle,
                      borderColor: isActive ? brand.yellow : theme.border,
                    },
                  ]}
                  onPress={() => {
                    triggerSelectionHaptic();
                    setSelectedSource(item);
                  }}
                >
                  <Text
                    style={[
                      styles.sourceFilterText,
                      {
                        color: isActive ? brand.navy : theme.secondaryText,
                      },
                    ]}
                  >
                    {item === "TÜMÜ" ? "Tüm Kaynaklar" : item}
                  </Text>
                </TouchableOpacity>
              );
            }}
          />
        )}
      </View>

      {loading ? (
        <View style={styles.listContainer}>
          <NewsCardSkeleton />
          <NewsCardSkeleton />
          <NewsCardSkeleton />
          <NewsCardSkeleton />
        </View>
      ) : (
        <FlatList
          data={filteredNews}
          keyExtractor={(item) => item.id}
          contentContainerStyle={[
            styles.listContainer,
            { paddingBottom: 40 + miniPlayerInset },
          ]}
          showsVerticalScrollIndicator={false}
          initialNumToRender={10}
          maxToRenderPerBatch={8}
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
          renderItem={renderNewsItem}
          ListEmptyComponent={
            <RetryEmptyState
              icon="newspaper-outline"
              message="Bu filtrede haber bulunamadı."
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
  filterRow: {
    borderBottomWidth: 1,
  },
  filterPill: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
    marginRight: 8,
  },
  filterPillText: {
    fontSize: 11,
    fontWeight: "bold",
  },
  sourceFilterPill: {
    paddingHorizontal: 11,
    paddingVertical: 4,
    borderRadius: 14,
    borderWidth: 1,
    marginRight: 7,
  },
  sourceFilterText: {
    fontSize: 10,
    fontWeight: "700",
  },
  centerContainer: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 50,
  },
  listContainer: {
    padding: 16,
    paddingBottom: 40,
  },
  newsCard: {
    flexDirection: "row",
    borderRadius: Radius.md,
    overflow: "hidden",
    marginBottom: 14,
    borderWidth: 1,
  },
  newsImage: {
    width: 108,
    height: 108,
  },
  newsContent: {
    flex: 1,
    padding: 12,
    justifyContent: "space-between",
  },
  newsMetaTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 6,
  },
  newsTag: {
    fontSize: 10,
    fontWeight: "800",
  },
  sourceChip: {
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 6,
  },
  sourceChipText: {
    fontSize: 9,
    fontWeight: "800",
  },
  newsTitle: {
    fontSize: 14,
    fontWeight: "bold",
    marginVertical: 4,
    lineHeight: 18,
  },
  newsDate: {
    fontSize: 11,
  },
});
