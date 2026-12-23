import { ArrowDown, ArrowUp } from "lucide-react-native";
import { StyleSheet, View } from "react-native";
import { SheetButton } from "@/components/sheet";
import type { StepDirection } from "@/components/spice-edit-card";

type SpiceMoveButtonsProps = {
  /** Whether the row has a place above it to move to. */
  canMoveUp: boolean;
  /** Whether the row has a place below it to move to. */
  canMoveDown: boolean;
  /** Called when the row should move one place. */
  onStep: (direction: StepDirection) => void;
};

/** Renders the Move up and Move down buttons of an edit sheet, side by side. */
export default function SpiceMoveButtons({ canMoveUp, canMoveDown, onStep }: SpiceMoveButtonsProps) {
  return (
    <View style={styles.pair}>
      <SheetButton
        label="Move up"
        icon={ArrowUp}
        filled
        disabled={!canMoveUp}
        onPress={() => onStep("up")}
        style={styles.half}
      />
      <SheetButton
        label="Move down"
        icon={ArrowDown}
        filled
        disabled={!canMoveDown}
        onPress={() => onStep("down")}
        style={styles.half}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  pair: { flexDirection: "row", gap: 10, paddingTop: 8, paddingHorizontal: 16 },
  half: { flex: 1, marginHorizontal: 0 },
});
