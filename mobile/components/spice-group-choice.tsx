import { StyleSheet, View } from "react-native";
import CheckRow from "@/components/check-row";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import type { KitchenBasicsList } from "@/lib/kitchen-basics";

type SpiceGroupChoiceProps = {
  /** The heading above the choices. */
  title: string;
  /** The groups to choose from, first to last. */
  groups: KitchenBasicsList;
  /** `null` when no group is chosen. */
  chosenId: string | null;
  /** Called with a group's id when it is tapped. */
  onChoose: (groupId: string) => void;
};

/** Renders the household's groups as a list to pick one from. */
export default function SpiceGroupChoice({
  title,
  groups,
  chosenId,
  onChoose,
}: SpiceGroupChoiceProps) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={title}>
      <SectionHeader title={title} style={styles.title} />
      <Card padded={false} style={styles.card}>
        {groups.map((group) => (
          <CheckRow
            key={group.id}
            role="radio"
            label={group.name}
            checked={group.id === chosenId}
            onPress={() => onChoose(group.id)}
          />
        ))}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  title: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 8 },
  card: { marginHorizontal: 16 },
});
