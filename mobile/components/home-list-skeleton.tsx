import { View } from "react-native";
import { InventoryRowSkeleton } from "@/components/InventoryRow";
import { SkeletonBar, SkeletonPulse } from "@/components/skeleton";

const ROW_COUNT = 3;

/**
 * Holds Home's rows while the inventory and the saved layout load, shaped like
 * a titled row of food rows so the layout does not shift when it is replaced.
 */
export default function HomeListSkeleton() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading your kitchen"
      accessibilityState={{ busy: true }}
    >
      <SkeletonPulse style={{ paddingTop: 26 }}>
        <View style={{ marginHorizontal: 20, marginBottom: 12, height: 21, justifyContent: "center" }}>
          <SkeletonBar width={110} height={15} radius={4} />
        </View>
        <View style={{ paddingHorizontal: 16, gap: 6 }}>
          {Array.from({ length: ROW_COUNT }, (_, index) => (
            <InventoryRowSkeleton key={index} />
          ))}
        </View>
      </SkeletonPulse>
    </View>
  );
}
