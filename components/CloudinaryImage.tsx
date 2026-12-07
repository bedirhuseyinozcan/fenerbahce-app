import { useAppTheme } from "@/context/ThemeContext";
import { getCloudinaryUrl } from "@/utils/cloudinary";
import { Image, type ImageProps } from "expo-image";
import { memo, useCallback, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

interface CloudinaryImageProps extends Omit<ImageProps, "source"> {
  publicId: string;
  width?: number;
  height?: number;
  placeholderColor?: string;
}

const CloudinaryImage = memo(function CloudinaryImage({
  publicId,
  width,
  height,
  style,
  placeholderColor,
  transition = 0,
  ...props
}: CloudinaryImageProps) {
  const { theme, brand } = useAppTheme();
  const [failedUrl, setFailedUrl] = useState<string | null>(null);

  const optimizedUrl = getCloudinaryUrl(publicId, width, height);
  const hasError = failedUrl !== null && failedUrl === optimizedUrl;
  const bg = placeholderColor ?? theme.placeholder;
  const isFenerbahceCrest = publicId === "fener.png";

  const handleError = useCallback(() => {
    if (optimizedUrl) {
      setFailedUrl(optimizedUrl);
    }
  }, [optimizedUrl]);

  if (!optimizedUrl || hasError) {
    if (isFenerbahceCrest) {
      return (
        <View
          style={[
            styles.fbFallbackBadge,
            { backgroundColor: brand.navy, borderColor: brand.yellow },
            style,
          ]}
        >
          <Text style={[styles.fbFallbackText, { color: brand.yellow }]}>
            FB
          </Text>
        </View>
      );
    }

    return (
      <View
        style={[
          styles.fallbackBox,
          { backgroundColor: bg, borderColor: theme.border },
          style,
        ]}
      />
    );
  }

  return (
    <Image
      source={{ uri: optimizedUrl }}
      recyclingKey={optimizedUrl}
      style={style}
      transition={transition}
      cachePolicy="memory-disk"
      contentFit="cover"
      onError={handleError}
      {...props}
    />
  );
});

export default CloudinaryImage;

const styles = StyleSheet.create({
  fallbackBox: {
    borderRadius: 999,
    borderWidth: 1,
  },
  fbFallbackBadge: {
    borderRadius: 999,
    borderWidth: 1.5,
    alignItems: "center",
    justifyContent: "center",
  },
  fbFallbackText: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
});
