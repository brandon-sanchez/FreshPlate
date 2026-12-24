import { StyleSheet, View } from "react-native";
import { SkeletonBar, SkeletonPulse } from "@/components/skeleton";
import { SPICE_PICTURE_SIZE } from "@/components/spice-pictures";
import { Card } from "@/components/ui/card";
import { radius } from "@/constants/theme";

const PICTURES = 5;
const GROUPS = 5;

/** Holds the spice list's place while it loads: its row of pictures, then its folded groups. */
export default function SpiceListSkeleton() {
  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading your spices"
      accessibilityState={{ busy: true }}
    >
      <SkeletonPulse>
        <View style={styles.pictures}>
          {Array.from({ length: PICTURES }, (_, index) => (
            <View key={index} style={styles.picture}>
              <SkeletonBar
                width={SPICE_PICTURE_SIZE}
                height={SPICE_PICTURE_SIZE}
                radius={radius.pill}
              />
              <SkeletonBar width={48} height={11} radius={4} />
            </View>
          ))}
        </View>
        {Array.from({ length: GROUPS }, (_, index) => (
          <Card key={index} padded={false} style={styles.group}>
            <SkeletonBar width={140} height={14} radius={4} />
          </Card>
        ))}
      </SkeletonPulse>
    </View>
  );
}

const styles = StyleSheet.create({
  pictures: {
    flexDirection: "row",
    gap: 16,
    paddingTop: 12,
    paddingHorizontal: 20,
    paddingBottom: 26,
    overflow: "hidden",
  },
  picture: { alignItems: "center", gap: 10 },
  group: {
    marginHorizontal: 16,
    marginBottom: 20,
    height: 48,
    paddingHorizontal: 16,
    justifyContent: "center",
    borderRadius: radius.md,
  },
});
