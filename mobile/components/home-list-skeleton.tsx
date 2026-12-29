import { View } from "react-native";
import { SCREEN_INSET } from "@/components/home/home-row";
import { useHeroPhotoSize } from "@/components/home/use-it-up-card";
import { SkeletonBar, SkeletonPulse } from "@/components/skeleton";
import { lineHeight, radius, spacing } from "@/constants/theme";

/**
 * Holds Home's rows while the inventory and the saved layout load, shaped like
 * one large food photo with its name and button.
 */
export default function HomeListSkeleton() {
  const { width, height } = useHeroPhotoSize(1);
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading your kitchen"
      accessibilityState={{ busy: true }}
    >
      <SkeletonPulse
        style={{ paddingTop: spacing.xl, paddingHorizontal: SCREEN_INSET, gap: spacing.md }}
      >
        <SkeletonBar width={width} height={height} radius={radius.xl} />
        <SkeletonBar width={180} height={lineHeight.largeTitle} radius={radius.sm} />
        <SkeletonBar width={220} height={lineHeight.body} radius={radius.sm} />
        <SkeletonBar width={width} height={48} radius={radius.md} />
      </SkeletonPulse>
    </View>
  );
}
