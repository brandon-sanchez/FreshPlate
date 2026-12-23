import { ArrowDown, ArrowUp, Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import {
  Sheet,
  SheetButton,
  SheetError,
  SheetField,
  SheetFooter,
  SheetNote,
} from "@/components/sheet";
import { countItems, type StepDirection } from "@/components/spice-edit-card";
import {
  canKeepItems,
  MAX_NAME_LENGTH,
  renameGroup,
  type KitchenBasicGroup,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

type SpiceGroupSheetProps = {
  /** Whether the sheet shows. */
  open: boolean;
  /** Called when the sheet should close, whether or not something changed. */
  onClose: () => void;
  /** The household's list, for the group's place and the names in use. */
  list: KitchenBasicsList;
  /** The group to edit, as `list` has it, or as it last was once it is gone. */
  group: KitchenBasicGroup;
  /** Called after `onClose` with a name the list accepts. */
  onSave: (name: string) => void;
  /** Called when the group should move one place. The sheet stays open. */
  onStep: (direction: StepDirection) => void;
  /** Called after `onClose`. `keep` moves the group's items to "Other". */
  onRemove: (items: "keep" | "drop") => void;
};

/**
 * Renders the "Edit group" sheet: rename a group, move it one place at a time,
 * or remove it. Removing a group that has items first asks what to do with them.
 */
export default function SpiceGroupSheet({ open, onClose, ...form }: SpiceGroupSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit group" closeLabel="Close" size="short">
      <GroupForm
        {...form}
        onSave={(name) => {
          onClose();
          form.onSave(name);
        }}
        onRemove={(items) => {
          onClose();
          form.onRemove(items);
        }}
      />
    </Sheet>
  );
}

function GroupForm({
  list,
  group,
  onSave,
  onStep,
  onRemove,
}: Omit<SpiceGroupSheetProps, "open" | "onClose">) {
  const [name, setName] = useState(group.name);
  const [asking, setAsking] = useState(false);
  const check = renameGroup(list, group.id, name);
  const index = list.findIndex((g) => g.id === group.id);
  const isGone = index < 0;
  const save = () => {
    if (check.ok) onSave(name);
  };
  return (
    <>
      <SheetField
        value={name}
        onChangeText={setName}
        onSubmit={save}
        placeholder="Group name"
        label="Group name"
        maxLength={MAX_NAME_LENGTH}
      />
      <SheetError
        message={
          isGone
            ? "This group isn't on your list anymore."
            : !check.ok && check.refusal === "duplicate"
              ? "You already have a group with that name."
              : null
        }
      />
      <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
        <View style={styles.pair}>
          <SheetButton
            label="Move up"
            icon={ArrowUp}
            filled
            disabled={index <= 0}
            onPress={() => onStep("up")}
            style={styles.half}
          />
          <SheetButton
            label="Move down"
            icon={ArrowDown}
            filled
            disabled={isGone || index === list.length - 1}
            onPress={() => onStep("down")}
            style={styles.half}
          />
        </View>
        <SheetButton
          label="Remove group"
          icon={Trash2}
          tone="crit"
          disabled={isGone}
          onPress={() => (group.basics.length > 0 ? setAsking(true) : onRemove("drop"))}
          style={styles.remove}
        />
        {asking && !isGone ? (
          <>
            <SheetNote>{`What should happen to its ${countItems(group.basics.length)}?`}</SheetNote>
            {canKeepItems(group) ? (
              <SheetButton
                label="Keep them in Other"
                filled
                onPress={() => onRemove("keep")}
                style={styles.choice}
              />
            ) : null}
            <SheetButton
              label="Remove them too"
              tone="crit"
              filled
              onPress={() => onRemove("drop")}
              style={styles.choice}
            />
          </>
        ) : null}
      </ScrollView>
      <SheetFooter label="Save" disabled={!check.ok} onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({
  body: { paddingBottom: 12 },
  pair: { flexDirection: "row", gap: 10, paddingTop: 8, paddingHorizontal: 16 },
  half: { flex: 1, marginHorizontal: 0 },
  remove: { marginTop: 14 },
  choice: { marginTop: 8 },
});
