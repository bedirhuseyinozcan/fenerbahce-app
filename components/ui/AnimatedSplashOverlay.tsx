import { Brand } from "@/constants/theme";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import { memo, useEffect } from "react";
import { StyleSheet, Text, View } from "react-native";
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSequence,
  withSpring,
  withTiming,
} from "react-native-reanimated";

interface AnimatedSplashOverlayProps {
  onFinish: () => void;
}

export const AnimatedSplashOverlay = memo(function AnimatedSplashOverlay({
  onFinish,
}: AnimatedSplashOverlayProps) {
  const containerOpacity = useSharedValue(1);
  const containerScale = useSharedValue(1);
  const logoScale = useSharedValue(0.72);
  const logoOpacity = useSharedValue(0);
  const outerRingScale = useSharedValue(0.6);
  const outerRingOpacity = useSharedValue(0);
  const innerRingScale = useSharedValue(0.78);
  const innerRingOpacity = useSharedValue(0);
  const shimmerX = useSharedValue(-150);
  const shimmerOpacity = useSharedValue(0);
  const textTranslateY = useSharedValue(16);
  const textOpacity = useSharedValue(0);
  const dividerScaleX = useSharedValue(0);

  useEffect(() => {
    logoOpacity.value = withTiming(1, {
      duration: 360,
      easing: Easing.out(Easing.cubic),
    });
    logoScale.value = withSpring(1, {
      damping: 13,
      stiffness: 150,
      mass: 0.9,
    });

    outerRingOpacity.value = withSequence(
      withDelay(80, withTiming(0.5, { duration: 420, easing: Easing.out(Easing.quad) })),
      withTiming(0.22, { duration: 550, easing: Easing.inOut(Easing.ease) }),
    );
    outerRingScale.value = withDelay(
      60,
      withTiming(1.16, { duration: 920, easing: Easing.out(Easing.cubic) }),
    );

    innerRingOpacity.value = withDelay(
      120,
      withTiming(0.65, { duration: 420, easing: Easing.out(Easing.quad) }),
    );
    innerRingScale.value = withDelay(
      100,
      withSpring(1, { damping: 14, stiffness: 120 }),
    );

    shimmerOpacity.value = withDelay(
      280,
      withSequence(
        withTiming(0.65, { duration: 140 }),
        withTiming(0, { duration: 360 }),
      ),
    );
    shimmerX.value = withDelay(
      280,
      withTiming(150, { duration: 500, easing: Easing.inOut(Easing.cubic) }),
    );

    textOpacity.value = withDelay(
      240,
      withTiming(1, { duration: 380, easing: Easing.out(Easing.cubic) }),
    );
    textTranslateY.value = withDelay(
      240,
      withTiming(0, { duration: 420, easing: Easing.out(Easing.cubic) }),
    );
    dividerScaleX.value = withDelay(
      340,
      withTiming(1, { duration: 360, easing: Easing.out(Easing.cubic) }),
    );

    containerOpacity.value = withDelay(
      1180,
      withTiming(0, { duration: 340, easing: Easing.in(Easing.cubic) }),
    );
    containerScale.value = withDelay(
      1180,
      withTiming(1.06, { duration: 340, easing: Easing.in(Easing.cubic) }),
    );

    const finishTimer = setTimeout(() => {
      onFinish();
    }, 1540);

    return () => {
      clearTimeout(finishTimer);
      cancelAnimation(containerOpacity);
      cancelAnimation(containerScale);
      cancelAnimation(logoScale);
      cancelAnimation(logoOpacity);
      cancelAnimation(outerRingScale);
      cancelAnimation(outerRingOpacity);
      cancelAnimation(innerRingScale);
      cancelAnimation(innerRingOpacity);
      cancelAnimation(shimmerX);
      cancelAnimation(shimmerOpacity);
      cancelAnimation(textTranslateY);
      cancelAnimation(textOpacity);
      cancelAnimation(dividerScaleX);
    };
  }, [
    containerOpacity,
    containerScale,
    dividerScaleX,
    innerRingOpacity,
    innerRingScale,
    logoOpacity,
    logoScale,
    onFinish,
    outerRingOpacity,
    outerRingScale,
    shimmerOpacity,
    shimmerX,
    textOpacity,
    textTranslateY,
  ]);

  const containerStyle = useAnimatedStyle(() => ({
    opacity: containerOpacity.value,
    transform: [{ scale: containerScale.value }],
  }));

  const outerRingStyle = useAnimatedStyle(() => ({
    opacity: outerRingOpacity.value,
    transform: [{ scale: outerRingScale.value }],
  }));

  const innerRingStyle = useAnimatedStyle(() => ({
    opacity: innerRingOpacity.value,
    transform: [{ scale: innerRingScale.value }],
  }));

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logoOpacity.value,
    transform: [{ scale: logoScale.value }],
  }));

  const shimmerStyle = useAnimatedStyle(() => ({
    opacity: shimmerOpacity.value,
    transform: [{ translateX: shimmerX.value }, { rotate: "24deg" }],
  }));

  const textStyle = useAnimatedStyle(() => ({
    opacity: textOpacity.value,
    transform: [{ translateY: textTranslateY.value }],
  }));

  const dividerStyle = useAnimatedStyle(() => ({
    transform: [{ scaleX: dividerScaleX.value }],
  }));

  return (
    <Animated.View
      pointerEvents="none"
      style={[styles.overlay, containerStyle]}
    >
      <LinearGradient
        colors={["#092854", "#051836", "#020A17"]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.centerStage}>
        <View style={styles.emblemStage}>
          <Animated.View style={[styles.outerRing, outerRingStyle]} />
          <Animated.View style={[styles.innerRing, innerRingStyle]} />

          <Animated.View style={[styles.logoCard, logoStyle]}>
            <Image
              source={require("@/assets/images/icon.png")}
              style={styles.logoImage}
              contentFit="cover"
              transition={0}
            />
            <Animated.View style={[styles.shimmerBeam, shimmerStyle]} />
          </Animated.View>
        </View>

        <Animated.View style={[styles.brandBlock, textStyle]}>
          <View style={styles.titleRow}>
            <Text style={styles.brandTitle}>FENERBAHÇE</Text>
            <Text style={[styles.brandYear, { color: Brand.yellow }]}>
              1907
            </Text>
          </View>
          <Animated.View
            style={[
              styles.goldDivider,
              { backgroundColor: Brand.yellow },
              dividerStyle,
            ]}
          />
          <Text style={styles.brandSubtitle}>
            CANLI SKOR • FİKSTÜR • MARŞLAR
          </Text>
        </Animated.View>
      </View>

      <Animated.View style={[styles.bottomTag, textStyle]}>
        <Text style={styles.bottomTagText}>BAĞIMSIZ TARAFTAR PORTALI</Text>
      </Animated.View>
    </Animated.View>
  );
});

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 999,
    alignItems: "center",
    justifyContent: "center",
  },
  centerStage: {
    alignItems: "center",
    justifyContent: "center",
  },
  emblemStage: {
    width: 196,
    height: 196,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 26,
  },
  outerRing: {
    position: "absolute",
    width: 192,
    height: 192,
    borderRadius: 96,
    borderWidth: 1,
    borderColor: "rgba(255, 237, 0, 0.32)",
  },
  innerRing: {
    position: "absolute",
    width: 158,
    height: 158,
    borderRadius: 79,
    borderWidth: 1.5,
    borderColor: "rgba(255, 237, 0, 0.45)",
    backgroundColor: "rgba(255, 237, 0, 0.04)",
  },
  logoCard: {
    width: 124,
    height: 124,
    borderRadius: 30,
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "rgba(255, 237, 0, 0.72)",
    backgroundColor: "#062043",
    elevation: 14,
  },
  logoImage: {
    width: "100%",
    height: "100%",
  },
  shimmerBeam: {
    position: "absolute",
    top: -30,
    bottom: -30,
    width: 44,
    backgroundColor: "rgba(255, 248, 196, 0.52)",
  },
  brandBlock: {
    alignItems: "center",
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "baseline",
    gap: 8,
  },
  brandTitle: {
    color: "#FFFFFF",
    fontSize: 25,
    fontWeight: "900",
    letterSpacing: 2.2,
  },
  brandYear: {
    fontSize: 25,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  goldDivider: {
    width: 68,
    height: 2.5,
    borderRadius: 2,
    marginTop: 10,
    marginBottom: 10,
  },
  brandSubtitle: {
    color: "rgba(255, 255, 255, 0.72)",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 2,
  },
  bottomTag: {
    position: "absolute",
    bottom: 42,
    alignItems: "center",
  },
  bottomTagText: {
    color: "rgba(255, 237, 0, 0.56)",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 2.2,
  },
});
