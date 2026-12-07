import { Radius } from "@/constants/theme";
import { useAppTheme } from "@/context/ThemeContext";
import { triggerSelectionHaptic } from "@/utils/haptics";
import Ionicons from "@expo/vector-icons/Ionicons";
import { memo } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";

interface RetryEmptyStateProps {
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  message: string;
  onRetry?: () => void;
  retryLabel?: string;
}

export const RetryEmptyState = memo(function RetryEmptyState({
  icon = "cloud-offline-outline",
  message,
  onRetry,
  retryLabel = "Yeniden Dene",
}: RetryEmptyStateProps) {
  const { theme, brand } = useAppTheme();

  return (
    <View style={styles.container}>
      <View
        style={[
          styles.iconWrap,
          { backgroundColor: theme.surfaceSubtle, borderColor: theme.border },
        ]}
      >
        <Ionicons name={icon} size={26} color={theme.accent} />
      </View>
      <Text style={[styles.message, { color: theme.secondaryText }]}>
        {message}
      </Text>
      {onRetry ? (
        <TouchableOpacity
          style={[styles.retryBtn, { backgroundColor: brand.navy }]}
          onPress={() => {
            triggerSelectionHaptic();
            onRetry();
          }}
          activeOpacity={0.82}
        >
          <Ionicons name="refresh" size={14} color={brand.yellow} />
          <Text style={[styles.retryText, { color: brand.yellow }]}>
            {retryLabel}
          </Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
});

const styles = StyleSheet.create({
  container: {
    paddingVertical: 42,
    paddingHorizontal: 24,
    alignItems: "center",
    justifyContent: "center",
    gap: 12,
  },
  iconWrap: {
    width: 52,
    height: 52,
    borderRadius: 26,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  message: {
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
  },
  retryBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: Radius.md,
    marginTop: 4,
  },
  retryText: {
    fontSize: 12,
    fontWeight: "800",
  },
});
