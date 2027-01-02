import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { SectionHeader } from "@/components/ui/section-header";

type FieldGroupProps = {
  /** The heading over the field, shown uppercase. */
  title: string;
  /** The field or control the heading names. */
  children: ReactNode;
};

/**
 * Renders an editor field under its {@link SectionHeader}, held closer to the
 * field than to the group above it.
 */
export function FieldGroup({ title, children }: FieldGroupProps) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
      <SectionHeader title={title} />
      {children}
    </View>
  );
}
