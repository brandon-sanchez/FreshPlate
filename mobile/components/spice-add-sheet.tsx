import { useState } from "react";
import { ScrollView, StyleSheet } from "react-native";
import CheckRow from "@/components/check-row";
import { Sheet, SheetField, SheetFooter, SheetNote } from "@/components/sheet";
import SpiceGroupChoice from "@/components/spice-group-choice";
import { Card } from "@/components/ui/card";
import { SectionHeader } from "@/components/ui/section-header";
import {
  findBasic,
  MAX_NAME_LENGTH,
  nameKey,
  type KitchenBasicGroup,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";
import { guessGroup, resolveName, searchBasics } from "@/lib/kitchen-basics-search";

const MAX_SUGGESTIONS = 4;

type SpiceAddSheetProps = {
  /** Whether the sheet shows. */
  open: boolean;
  /** Called when the sheet should close, whether or not something was added. */
  onClose: () => void;
  /** The household's list, to check names against. */
  list: KitchenBasicsList;
  /** Called after `onClose` with the name to add and its group. */
  onAdd: (name: string, groupId: string) => void;
};

/**
 * Renders the "Add a spice" sheet: a name field, items that match it, and the
 * group to put it in. The group starts as the likely one for the name. A name
 * that is already on the list can only be ticked where it is.
 */
export default function SpiceAddSheet({ open, onClose, list, onAdd }: SpiceAddSheetProps) {
  return (
    <Sheet open={open} onClose={onClose} title="Add a spice" closeLabel="Cancel" size="tall">
      <AddForm
        list={list}
        onAdd={(name, groupId) => {
          onClose();
          onAdd(name, groupId);
        }}
      />
    </Sheet>
  );
}

function AddForm({ list, onAdd }: Pick<SpiceAddSheetProps, "list" | "onAdd">) {
  const [typed, setTyped] = useState("");
  const [pickedId, setPickedId] = useState<string | null>(null);

  const hasName = nameKey(typed) !== "";
  const { exact, suggestions, isTypoMatch } = searchBasics(list, typed);
  const name = resolveName(list, typed);
  const listed = hasName ? findBasic(list, name) : null;
  const groupFor = (item: string): KitchenBasicGroup | undefined => {
    const id = findBasic(list, item)?.group.id ?? pickedId ?? guessGroup(list, item);
    return list.find((g) => g.id === id) ?? list[0];
  };
  const group = groupFor(name);
  const matches = suggestions
    .filter((s) => s.name !== exact || s.alias !== null)
    .slice(0, MAX_SUGGESTIONS);

  const finish = finishButton();
  function finishButton() {
    if (!hasName || !group) return { label: "Add", disabled: true };
    if (!listed) return { label: `Add to ${group.name}`, disabled: false };
    if (listed.basic.onHand) return { label: "Already on your list", disabled: true };
    return { label: `Tick ${listed.basic.name}`, disabled: false };
  }

  const add = (item: string) => {
    const target = groupFor(item);
    if (target) onAdd(item, target.id);
  };

  return (
    <>
      <SheetField
        value={typed}
        onChangeText={setTyped}
        onSubmit={() => {
          if (!finish.disabled) add(name);
        }}
        placeholder="Spice, blend or sauce"
        label="Name"
        maxLength={MAX_NAME_LENGTH}
        autoFocus
      />
      <ScrollView
        style={styles.body}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {hasName ? null : (
          <SheetNote>Type a name. We’ll suggest a group for it, and you can change it.</SheetNote>
        )}
        {hasName && matches.length > 0 ? (
          <>
            <SectionHeader title={isTypoMatch ? "Did you mean" : "Matches"} style={styles.section} />
            <Card padded={false} style={styles.card}>
              {matches.map((match) => {
                const home = findBasic(list, match.name);
                return (
                  <CheckRow
                    key={match.name}
                    role="button"
                    label={match.name}
                    detail={
                      match.alias
                        ? `Also called ${match.alias}`
                        : home
                          ? `In ${home.group.name}`
                          : undefined
                    }
                    checked={home?.basic.onHand ?? false}
                    onPress={() => add(match.name)}
                  />
                );
              })}
            </Card>
          </>
        ) : null}
        {listed ? <SheetNote>{`${listed.basic.name} is in ${listed.group.name}.`}</SheetNote> : null}
        {hasName && !listed ? (
          <SpiceGroupChoice
            title="Put it in"
            groups={list}
            chosenId={group?.id ?? null}
            onChoose={setPickedId}
          />
        ) : null}
      </ScrollView>
      <SheetFooter label={finish.label} disabled={finish.disabled} onPress={() => add(name)} />
    </>
  );
}

const styles = StyleSheet.create({
  body: { flex: 1 },
  content: { paddingBottom: 12 },
  section: { paddingTop: 18, paddingHorizontal: 20, paddingBottom: 8 },
  card: { marginHorizontal: 16 },
});
