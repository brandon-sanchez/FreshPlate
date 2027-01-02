import { useState } from "react";
import { Sheet, SheetError, SheetField, SheetFooter } from "@/components/sheet";
import {
  addGroup,
  MAX_GROUPS,
  MAX_NAME_LENGTH,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";

type SpiceNewGroupSheetProps = {
  /** Whether the sheet shows. */
  open: boolean;
  /** Called when the sheet should close, whether or not something was added. */
  onClose: () => void;
  /** The household's list, to check names against. */
  list: KitchenBasicsList;
  /** Called after `onClose` with a name the list accepts. */
  onAdd: (name: string) => void;
};

/** Renders the "Add a group" sheet, which names a group and refuses a name in use. */
export default function SpiceNewGroupSheet({
  open,
  onClose,
  list,
  onAdd,
}: SpiceNewGroupSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Add a group" closeLabel="Close" size="short">
      <NewGroupForm
        list={list}
        onAdd={(name) => {
          onClose();
          onAdd(name);
        }}
      />
    </Sheet>
  );
}

function NewGroupForm({ list, onAdd }: Pick<SpiceNewGroupSheetProps, "list" | "onAdd">) {
  const [name, setName] = useState("");
  const check = addGroup(list, { id: "new", name });
  const refusal = check.ok ? null : check.refusal;
  const message =
    refusal === "duplicate"
      ? "You already have a group with that name."
      : refusal === "groups-full"
        ? `You can have up to ${MAX_GROUPS} groups. Remove one to add another.`
        : null;
  const submit = () => {
    if (check.ok) onAdd(name);
  };
  return (
    <>
      <SheetField
        value={name}
        onChangeText={setName}
        onSubmit={submit}
        placeholder="Like Baking or Grilling"
        label="Group name"
        maxLength={MAX_NAME_LENGTH}
        autoFocus
      />
      <SheetError message={message} />
      <SheetFooter label="Add group" disabled={!check.ok} onPress={submit} />
    </>
  );
}
