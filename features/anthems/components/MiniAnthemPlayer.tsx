import { Radius } from "@/constants/theme";
import {
  useAnthemControls,
  useAnthemProgress,
} from "@/context/AnthemPlayerContext";
import { useAppTheme } from "@/context/ThemeContext";
import Ionicons from "@expo/vector-icons/Ionicons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { useRouter, useSegments } from "expo-router";
import { memo } from "react";
import {
  ActivityIndicator,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

const MiniProgressBar = memo(function MiniProgressBar({
  color,
}: {
  color: string;
}) {
  const { progressPercent } = useAnthemProgress();
  return (
    <View style={styles.progressTrack}>
      <View
        style={[
          styles.progressFill,
          { width: `${progressPercent}%`, backgroundColor: color },
        ]}
      />
    </View>
  );
});

const MiniPlayButton = memo(function MiniPlayButton({
  isPlaying,
  onPress,
  bgColor,
  iconColor,
}: {
  isPlaying: boolean;
  onPress: () => void;
  bgColor: string;
  iconColor: string;
}) {
  const { isBuffering } = useAnthemProgress();
  return (
    <TouchableOpacity
      onPress={onPress}
      style={[styles.playBtn, { backgroundColor: bgColor }]}
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
    >
      {isBuffering ? (
        <ActivityIndicator size="small" color={iconColor} />
      ) : (
        <Ionicons
          name={isPlaying ? "pause" : "play"}
          size={16}
          color={iconColor}
          style={{ marginLeft: isPlaying ? 0 : 1.5 }}
        />
      )}
    </TouchableOpacity>
  );
});

export const MiniAnthemPlayer = memo(function MiniAnthemPlayer() {
  const {
    currentTrack,
    isPlaying,
    hasActivated,
    miniDismissed,
    togglePlay,
    playNext,
    dismissMiniPlayer,
  } = useAnthemControls();
  const { brand } = useAppTheme();
  const segments = useSegments();
  const insets = useSafeAreaInsets();
  const router = useRouter();

  const segmentList = segments as readonly string[];
  const isOnMarslar = segmentList.includes("marslar");

  if (!hasActivated || miniDismissed || isOnMarslar) {
    return null;
  }

  const isInTabs = segmentList[0] === "(tabs)";
  const bottomOffset = isInTabs
    ? insets.bottom + 62
    : Math.max(insets.bottom, 12) + 8;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.wrapper, { bottom: bottomOffset }]}
    >
      <LinearGradient
        colors={[brand.navyLight, brand.navyDark]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={[styles.bar, { borderColor: "rgba(255, 237, 0, 0.35)" }]}
      >
        <MiniProgressBar color={brand.yellow} />

        <View style={styles.contentRow}>
          <TouchableOpacity
            style={styles.trackPressArea}
            onPress={() => router.push("/(tabs)/marslar")}
            activeOpacity={0.85}
          >
            <Image
              source={
                currentTrack.coverImage
                  ? { uri: currentTrack.coverImage }
                  : require("@/assets/images/icon.png")
              }
              placeholder={require("@/assets/images/icon.png")}
              placeholderContentFit="cover"
              style={[styles.cover, { borderColor: brand.yellow }]}
              contentFit="cover"
              cachePolicy="memory-disk"
            />
            <View style={styles.textCol}>
              <Text style={styles.title} numberOfLines={1}>
                {currentTrack.title}
              </Text>
              <Text style={styles.artist} numberOfLines={1}>
                {currentTrack.artist}
              </Text>
            </View>
          </TouchableOpacity>

          <View style={styles.controls}>
            <MiniPlayButton
              isPlaying={isPlaying}
              onPress={togglePlay}
              bgColor={brand.yellow}
              iconColor={brand.navy}
            />

            <TouchableOpacity
              onPress={playNext}
              style={styles.iconBtn}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Ionicons name="play-skip-forward" size={18} color="#FFFFFF" />
            </TouchableOpacity>

            <TouchableOpacity
              onPress={dismissMiniPlayer}
              style={styles.iconBtn}
              hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
            >
              <Ionicons name="close" size={18} color="#9FB3CC" />
            </TouchableOpacity>
          </View>
        </View>
      </LinearGradient>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    position: "absolute",
    left: 12,
    right: 12,
    zIndex: 50,
  },
  bar: {
    borderRadius: Radius.md,
    borderWidth: 1,
    overflow: "hidden",
    elevation: 6,
  },
  progressTrack: {
    height: 2.5,
    width: "100%",
    backgroundColor: "rgba(255, 255, 255, 0.14)",
  },
  progressFill: {
    height: "100%",
  },
  contentRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 10,
    paddingVertical: 8,
    gap: 8,
  },
  trackPressArea: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  cover: {
    width: 40,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
  },
  textCol: {
    flex: 1,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 13,
    fontWeight: "800",
  },
  artist: {
    color: "#9FB3CC",
    fontSize: 11,
    marginTop: 1,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  playBtn: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  iconBtn: {
    padding: 4,
  },
});
