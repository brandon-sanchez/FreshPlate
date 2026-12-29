import { Trash2 } from "lucide-react-native";
import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import { Sheet, SheetButton, SheetError, SheetField, SheetFooter } from "@/components/sheet";
import type { StepDirection } from "@/components/spice-edit-card";
import SpiceGroupChoice from "@/components/spice-group-choice";
import SpiceMoveButtons from "@/components/spice-move-buttons";
import {
  findBasic,
  MAX_NAME_LENGTH,
  renameBasic,
  stepBasic,
  type KitchenBasic,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

type SpiceItemSheetProps = {
  /** Whether the sheet shows. */
  open: boolean;
  /** Called when the sheet should close, whether or not something changed. */
  onClose: () => void;
  /** The household's list, for the item's group and the names in use. */
  list: KitchenBasicsList;
  /** The item to edit, as it was when the sheet opened. */
  basic: KitchenBasic;
  /**
   * Called after `onClose` with a name the list accepts, and the group to move
   * the item to, or `null` to leave it where it is.
   */
  onSave: (name: string, newGroupId: string | null) => void;
  /**
   * Called when the item should move one place. Past the first or last place in
   * its group, it goes into the neighboring group. The sheet stays open.
   */
  onStep: (direction: StepDirection) => void;
  /** Called after `onClose` when the item should leave the list. */
  onRemove: () => void;
};

/**
 * Renders the "Edit item" sheet: rename an item, move it one place at a time,
 * put it in another group, or remove it from the list.
 */
export default function SpiceItemSheet({ open, onClose, ...form }: SpiceItemSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Edit item" closeLabel="Close" size="tall">
      <ItemForm
        {...form}
        onSave={(name, newGroupId) => {
          onClose();
          form.onSave(name, newGroupId);
        }}
        onRemove={() => {
          onClose();
          form.onRemove();
        }}
      />
    </Sheet>
  );
}

function ItemForm({
  list,
  basic,
  onSave,
  onStep,
  onRemove,
}: Omit<SpiceItemSheetProps, "open" | "onClose">) {
  const [name, setName] = useState(basic.name);
  const [pickedId, setPickedId] = useState<string | null>(null);
  const homeId = list.find((g) => g.basics.some((b) => b.id === basic.id))?.id ?? null;
  const isPickedGone = pickedId !== null && !list.some((g) => g.id === pickedId);
  const groupId = pickedId === null || isPickedGone ? homeId : pickedId;
  const check = renameBasic(list, basic.id, name);
  const taken = !check.ok && check.refusal === "duplicate" ? findBasic(list, name) : null;
  const problem =
    homeId === null
      ? "This item isn't on your list anymore."
      : taken
        ? `${taken.basic.name} is already in ${taken.group.name}.`
        : isPickedGone
          ? "The group you picked was removed. Choose another."
          : null;
  const save = () => {
    if (check.ok) onSave(name, groupId === homeId ? null : groupId);
  };
  return (
    <>
      <SheetField
        value={name}
        onChangeText={setName}
        onSubmit={save}
        placeholder="Name"
        label="Name"
        maxLength={MAX_NAME_LENGTH}
      />
      <SheetError message={problem} />
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        <SpiceMoveButtons
          canMoveUp={stepBasic(list, basic.id, "up").ok}
          canMoveDown={stepBasic(list, basic.id, "down").ok}
          onStep={onStep}
        />
        <SpiceGroupChoice title="Group" groups={list} chosenId={groupId} onChoose={setPickedId} />
        <SheetButton
          label="Remove from my list"
          icon={Trash2}
          tone="crit"
          disabled={homeId === null}
          onPress={onRemove}
          style={styles.remove}
        />
      </ScrollView>
      <SheetFooter label="Save" disabled={!check.ok} onPress={save} />
    </>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  content: { paddingBottom: 12 },
  remove: { marginTop: 14 },
});
