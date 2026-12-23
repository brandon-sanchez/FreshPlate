import { Plus } from "lucide-react-native";
import { randomUUID } from "expo-crypto";
import { useCallback, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { GestureDetector } from "react-native-gesture-handler";
import Animated from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import SpiceEditCard, {
  SpiceEditHeader,
  SpiceEditRow,
  type StepDirection,
} from "@/components/spice-edit-card";
import SpiceGroupSheet from "@/components/spice-group-sheet";
import SpiceItemSheet from "@/components/spice-item-sheet";
import SpiceNewGroupSheet from "@/components/spice-new-group-sheet";
import { listChangedToast, type KitchenBasicsEditor } from "@/hooks/useKitchenBasicsList";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useSpiceDrag, type Lifted } from "@/hooks/useSpiceDrag";
import { useTheme } from "@/hooks/useTheme";
import { useValueAfterCommit } from "@/hooks/useValueAfterCommit";
import {
  allBasics,
  moveBasic,
  moveGroup,
  removeBasic,
  removeGroup,
  renameBasic,
  renameGroup,
  stepBasic,
  type Edit,
  type KitchenBasic,
  type KitchenBasicGroup,
  type KitchenBasicsList,
} from "@/lib/kitchen-basics";
import { CARD_MARGIN } from "@/lib/spice-drag";
import Toast from "@/lib/toast";
import { fontSize, lineHeight, radius } from "@/constants/theme";

const CARD_GAP = 10;
const NO_GROUPS: ReadonlySet<string> = new Set();

type SpiceGroupsEditorProps = {
  /** The household's list. */
  list: KitchenBasicsList;
  /** Applies an edit and offers Undo. */
  change: KitchenBasicsEditor["change"];
  /** Adds a group with a name the list accepts and returns its id. */
  onAddGroup: (name: string) => string;
};

/**
 * Renders the edit screen of the spice list. Groups and items are dragged by
 * their handles, and tapping a name opens a sheet to rename, move or remove
 * it. Lifting a group closes every group. An item can be dropped anywhere in
 * an open group, or on a closed one, which takes it at its end.
 */
export default function SpiceGroupsEditor({ list, change, onAddGroup }: SpiceGroupsEditorProps) {
  const { colors, fonts, colorScheme } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const [openIds, setOpenIds] = useState(NO_GROUPS);
  const [sheet, setSheet] = useState<"group" | "basic" | "new-group" | null>(null);
  const [editedGroup, setEditedGroup] = useState<KitchenBasicGroup | null>(null);
  const [basic, setBasic] = useState<KitchenBasic | null>(null);
  const scrollToEnd = useRef(false);

  const closeAll = useCallback(() => setOpenIds(NO_GROUPS), []);
  const openGroup = useCallback((id: string) => setOpenIds((ids) => new Set(ids).add(id)), []);
  const toggleOpen = useCallback((id: string) => {
    setOpenIds((ids) => {
      const next = new Set(ids);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);

  const changeOrExplain = useCallback(
    (edit: (list: KitchenBasicsList) => Edit, undoText: string) => {
      if (change(edit, undoText)) Toast.show(listChangedToast(1));
    },
    [change],
  );
  const drop = useCallback(
    (lifted: Lifted) => {
      const moved = withMove(list, lifted);
      changeOrExplain((now) => withMove(now, lifted), describeMove(list, moved, lifted.id));
    },
    [changeOrExplain, list],
  );
  const drag = useSpiceDrag({
    list,
    openIds,
    gap: CARD_GAP,
    reducedMotion,
    onLiftGroup: closeAll,
    onDrop: drop,
  });
  const { lifted } = drag;
  const shown = useMemo(() => (lifted ? withSlot(list, lifted) : list), [list, lifted]);

  const slidesAfterLift = useValueAfterCommit(lifted !== null && !reducedMotion);

  const stepGroup = useCallback(
    (id: string, direction: StepDirection) => {
      const step = (now: KitchenBasicsList) =>
        moveGroup(now, id, now.findIndex((g) => g.id === id) + (direction === "up" ? -1 : 1));
      change(step, describeMove(list, step(list), id));
    },
    [change, list],
  );
  const stepItem = useCallback(
    (id: string, direction: StepDirection) => {
      const step = (now: KitchenBasicsList) => stepBasic(now, id, direction);
      const stepped = step(list);
      if (!stepped.ok) return;
      openGroup(homeOf(stepped.list, id)!.id);
      change(step, describeMove(list, stepped, id));
    },
    [change, list, openGroup],
  );
  const editGroup = useCallback((target: KitchenBasicGroup) => {
    setEditedGroup(target);
    setSheet("group");
  }, []);
  const editBasic = useCallback((target: KitchenBasic) => {
    setBasic(target);
    setSheet("basic");
  }, []);

  const group = list.find((g) => g.id === editedGroup?.id) ?? editedGroup;
  const closeSheet = () => setSheet(null);
  const remove = (target: KitchenBasicGroup, items: "keep" | "drop") => {
    const otherId = randomUUID();
    const text =
      target.basics.length === 0
        ? `Removed ${target.name}`
        : items === "keep"
          ? `Removed ${target.name}. Items are in Other`
          : `Removed ${target.name} and its items`;
    changeOrExplain((now) => {
      if (items === "keep") return removeGroup(now, target.id, { basics: "keep", otherId });
      if (hasGainedItems(now, target)) return { ok: false, refusal: "changed" };
      return removeGroup(now, target.id, { basics: "drop" });
    }, text);
  };
  const saveBasic = (target: KitchenBasic, name: string, newGroupId: string | null) => {
    changeOrExplain((now) => {
      const renamed = renameBasic(now, target.id, name);
      const staysPut = newGroupId === null || homeOf(now, target.id)?.id === newGroupId;
      if (!renamed.ok || staysPut) return renamed;
      return moveBasic(renamed.list, target.id, { groupId: newGroupId, index: Infinity });
    }, "Saved");
  };

  const liftedGroup = lifted && list.find((g) => g.id === lifted.id);
  const liftedBasic = lifted && allBasics(list).find((b) => b.id === lifted.id);
  const intoId = lifted?.slot.kind === "item" ? lifted.slot.intoId : null;

  return (
    <GestureDetector gesture={drag.gesture}>
      <View style={styles.screen} collapsable={false}>
        <Animated.ScrollView
          {...drag.scrollProps}
          onContentSizeChange={(width: number, height: number) => {
            drag.scrollProps.onContentSizeChange(width, height);
            if (scrollToEnd.current) {
              scrollToEnd.current = false;
              drag.scrollProps.ref.current?.scrollToEnd({ animated: !reducedMotion });
            }
          }}
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        >
          <Text style={[styles.intro, { color: colors.textMuted, fontFamily: fonts.body }]}>
            Drag to move. Tap a name to rename, move or remove it.
          </Text>
          <View
            onLayout={({ nativeEvent }) => drag.setListTop(nativeEvent.layout.y)}
            style={styles.cards}
          >
            {shown.map((g) => (
              <SpiceEditCard
                key={g.id}
                group={g}
                open={openIds.has(g.id)}
                liftedId={lifted?.id ?? null}
                targeted={g.id === intoId}
                slides={slidesAfterLift}
                onMeasure={drag.measure}
                onToggleOpen={toggleOpen}
                onEditGroup={editGroup}
                onEditBasic={editBasic}
                onStepGroup={stepGroup}
                onStepBasic={stepItem}
              />
            ))}
          </View>
          <Pressable
            onPress={() => setSheet("new-group")}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.addGroup,
              { borderColor: colors.textSubtle, opacity: pressed ? 0.6 : 1 },
            ]}
          >
            <Plus size={20} color={colors.accent} />
            <Text style={[styles.addText, { color: colors.accent, fontFamily: fonts.bodyStrong }]}>
              Add a group
            </Text>
          </Pressable>
        </Animated.ScrollView>
        {liftedGroup || liftedBasic ? (
          <Animated.View
            pointerEvents="none"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            style={[
              styles.floating,
              { backgroundColor: colorScheme === "dark" ? colors.surfaceAlt : colors.surface },
              drag.floatingStyle,
            ]}
          >
            {liftedGroup ? (
              <SpiceEditHeader group={liftedGroup} open={false} />
            ) : liftedBasic ? (
              <SpiceEditRow basic={liftedBasic} style={styles.floatingRow} />
            ) : null}
          </Animated.View>
        ) : null}
        {group ? (
          <SpiceGroupSheet
            open={sheet === "group"}
            onClose={closeSheet}
            list={list}
            group={group}
            onSave={(name) => changeOrExplain((now) => renameGroup(now, group.id, name), "Saved")}
            onStep={(direction) => stepGroup(group.id, direction)}
            onRemove={(items) => remove(group, items)}
          />
        ) : null}
        {basic ? (
          <SpiceItemSheet
            open={sheet === "basic"}
            onClose={closeSheet}
            list={list}
            basic={basic}
            onSave={(name, newGroupId) => saveBasic(basic, name, newGroupId)}
            onStep={(direction) => stepItem(basic.id, direction)}
            onRemove={() =>
              changeOrExplain((now) => removeBasic(now, basic.id), `Removed ${basic.name}`)
            }
          />
        ) : null}
        <SpiceNewGroupSheet
          open={sheet === "new-group"}
          onClose={closeSheet}
          list={list}
          onAdd={(name) => {
            openGroup(onAddGroup(name));
            scrollToEnd.current = true;
          }}
        />
      </View>
    </GestureDetector>
  );
}

function withMove(list: KitchenBasicsList, { id, slot }: Lifted): Edit {
  if (slot.kind === "group") return moveGroup(list, id, slot.index);
  return moveBasic(
    list,
    id,
    slot.intoId
      ? { groupId: slot.intoId, index: Infinity }
      : { groupId: slot.groupId, index: slot.index },
  );
}

function withSlot(list: KitchenBasicsList, { id, slot }: Lifted): KitchenBasicsList {
  const landed = slot.kind === "item" && homeOf(list, id)?.id === slot.intoId;
  if (landed) return list;
  const moved = slot.kind === "group" ? moveGroup(list, id, slot.index) : moveBasic(list, id, slot);
  return moved.ok ? moved.list : list;
}

function hasGainedItems(list: KitchenBasicsList, group: KitchenBasicGroup): boolean {
  const known = new Set(group.basics.map((b) => b.id));
  return !!list.find((g) => g.id === group.id)?.basics.some((b) => !known.has(b.id));
}

function homeOf(list: KitchenBasicsList, basicId: string) {
  return list.find((g) => g.basics.some((b) => b.id === basicId));
}

function describeMove(before: KitchenBasicsList, moved: Edit, id: string): string {
  if (!moved.ok) return "";
  const group = moved.list.find((g) => g.id === id);
  if (group) return `Moved ${group.name}`;
  const home = homeOf(moved.list, id);
  const name = home?.basics.find((b) => b.id === id)?.name;
  return homeOf(before, id)?.id === home?.id ? `Moved ${name}` : `${name} is in ${home?.name}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  intro: {
    paddingTop: 6,
    paddingHorizontal: 20,
    paddingBottom: 14,
    fontSize: fontSize.callout,
    lineHeight: lineHeight.callout,
  },
  cards: { gap: CARD_GAP },
  addGroup: {
    marginTop: CARD_GAP,
    marginHorizontal: CARD_MARGIN,
    minHeight: 48,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    borderWidth: 1.5,
    borderStyle: "dashed",
    borderRadius: radius.md,
  },
  addText: { fontSize: fontSize.body },
  floating: {
    position: "absolute",
    top: 0,
    left: CARD_MARGIN,
    right: CARD_MARGIN,
    borderRadius: radius.md,
    borderCurve: "continuous",
    shadowColor: "#000000",
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.22,
    shadowRadius: 24,
    elevation: 8,
  },
  floatingRow: { borderTopColor: "transparent" },
});
