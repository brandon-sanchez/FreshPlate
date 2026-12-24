import { randomUUID } from "expo-crypto";
import { Stack } from "expo-router";
import { CirclePlus, Leaf } from "lucide-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Pressable,
  ScrollView,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HIGHLIGHT_MS } from "@/components/check-row";
import EmptyState, { EmptyStateIcon } from "@/components/EmptyState";
import ErrorState from "@/components/ErrorState";
import SpiceAddSheet from "@/components/spice-add-sheet";
import SpiceGroupCard from "@/components/spice-group-card";
import SpiceListSkeleton from "@/components/spice-list-skeleton";
import SpiceNewGroupSheet from "@/components/spice-new-group-sheet";
import SpicePictures from "@/components/spice-pictures";
import { useFoodStock } from "@/hooks/useFoodStock";
import { useKitchenBasicsEditor, useKitchenBasicsList } from "@/hooks/useKitchenBasicsList";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTheme } from "@/hooks/useTheme";
import { foodNameKey } from "@/lib/foodName";
import { addGroup, cleanName, type KitchenBasic, type KitchenBasicsList } from "@/lib/kitchen-basics";
import { orderForPictures } from "@/lib/kitchen-basics-search";
import Toast from "@/lib/toast";

const FIRST_OPEN_GROUP = "Dried herbs";
const LANDED_ROW_TOP = 200;
const HEADER_BUTTON = 36;

type Landed = { basicId: string; scroll: boolean };

/**
 * The household's spices and staples: pictures of what is ticked, then groups
 * that fold, to tick items and add new ones. Items ticked in this visit lead
 * the pictures.
 */
export default function SpicesScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();
  const query = useKitchenBasicsList();
  const { data: list } = query;
  const editor = useKitchenBasicsEditor();
  const stock = useFoodStock();
  const scrollRef = useRef<ScrollView>(null);
  const contentRef = useRef<View>(null);
  const [toggledIds, setToggledIds] = useState<ReadonlySet<string> | null>(null);
  const [recentIds, setRecentIds] = useState<readonly string[]>([]);
  const [landed, setLanded] = useState<Landed | null>(null);
  const [sheet, setSheet] = useState<"add" | "new-group" | null>(null);
  const [picturesOnScreen, setPicturesOnScreen] = useState(true);
  const picturesHeight = useRef(0);

  const openIds = useMemo(() => toggledIds ?? firstOpenIds(list ?? []), [toggledIds, list]);
  const openIdsRef = useRef(openIds);
  openIdsRef.current = openIds;
  const stocked = useMemo(
    () => new Set((stock.data ?? []).map((food) => foodNameKey(food.name))),
    [stock.data],
  );
  const pictures = useMemo(() => orderForPictures(list ?? [], recentIds), [list, recentIds]);

  const openGroup = useCallback((groupId: string) => {
    setToggledIds(new Set(openIdsRef.current).add(groupId));
  }, []);
  const toggleOpen = useCallback((groupId: string) => {
    const next = new Set(openIdsRef.current);
    if (!next.delete(groupId)) next.add(groupId);
    setToggledIds(next);
  }, []);
  const lead = useCallback((basicId: string) => {
    setRecentIds((ids) => [basicId, ...ids.filter((id) => id !== basicId)]);
  }, []);

  const tick = useCallback(
    (basic: KitchenBasic, onHand: boolean) => {
      editor.setOnHand(basic.id, onHand);
      if (onHand) lead(basic.id);
    },
    [editor, lead],
  );
  const add = useCallback(
    (name: string, groupId: string, scroll: boolean) => {
      const result = editor.add(name, groupId);
      if (!result.ok) {
        Toast.show(
          result.refusal === "list-full"
            ? {
                type: "info",
                text1: "Your list is full",
                text2: "Remove something you don't use to add another.",
              }
            : { type: "error", text1: `Couldn't add ${cleanName(name)}`, text2: "Try again." },
        );
        return;
      }
      openGroup(result.groupId);
      lead(result.basicId);
      setLanded({ basicId: result.basicId, scroll });
    },
    [editor, lead, openGroup],
  );
  const addInGroup = useCallback(
    (name: string, groupId: string) => add(name, groupId, false),
    [add],
  );
  const addNewGroup = (name: string) => {
    const id = randomUUID();
    editor.change((now) => addGroup(now, { id, name }), `Added ${cleanName(name)}`);
    openGroup(id);
  };

  useEffect(() => {
    if (!landed) return;
    const timer = setTimeout(() => setLanded(null), HIGHLIGHT_MS);
    return () => clearTimeout(timer);
  }, [landed]);
  const highlightedRef = useCallback(
    (row: View | null) => {
      if (!row || !landed?.scroll || !contentRef.current) return;
      row.measureLayout(contentRef.current, (_x, y) => {
        scrollRef.current?.scrollTo({ y: y - LANDED_ROW_TOP, animated: !reducedMotion });
      });
    },
    [landed, reducedMotion],
  );

  const trackPictures = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    setPicturesOnScreen(nativeEvent.contentOffset.y < picturesHeight.current);
  };

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <Stack.Screen
        options={{
          title: "Spices and staples",
          headerBackTitle: "Profile",
          headerBackButtonDisplayMode: "minimal",
          headerRight: () =>
            list ? (
              <Pressable
                onPress={() => setSheet(list.length > 0 ? "add" : "new-group")}
                accessibilityRole="button"
                accessibilityLabel="Add a spice"
                hitSlop={4}
                style={({ pressed }) => ({
                  width: HEADER_BUTTON,
                  height: HEADER_BUTTON,
                  alignItems: "center",
                  justifyContent: "center",
                  opacity: pressed ? 0.6 : 1,
                })}
              >
                <CirclePlus size={24} color={colors.text} />
              </Pressable>
            ) : null,
        }}
      />
      {list && list.length > 0 ? (
        <ScrollView
          ref={scrollRef}
          onScroll={trackPictures}
          scrollEventThrottle={32}
          automaticallyAdjustKeyboardInsets
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          contentContainerStyle={{ paddingBottom: insets.bottom + 20 }}
        >
          <View ref={contentRef}>
            <View
              onLayout={({ nativeEvent }) => {
                picturesHeight.current = nativeEvent.layout.height;
              }}
              style={{ paddingTop: pictures.length > 0 ? 0 : 12 }}
            >
              {pictures.length > 0 ? (
                <SpicePictures basics={pictures} onScreen={picturesOnScreen} />
              ) : null}
            </View>
            {list.map((group) => (
              <SpiceGroupCard
                key={group.id}
                group={group}
                open={openIds.has(group.id)}
                onToggleOpen={toggleOpen}
                onTick={tick}
                onAdd={addInGroup}
                stocked={stocked}
                highlightedId={
                  group.basics.some((b) => b.id === landed?.basicId) ? landed!.basicId : null
                }
                highlightedRef={highlightedRef}
                scrollRef={scrollRef}
              />
            ))}
          </View>
        </ScrollView>
      ) : list ? (
        <EmptyState
          icon={
            <EmptyStateIcon>
              <Leaf size={24} color={colors.accent} />
            </EmptyStateIcon>
          }
          title="No groups yet"
          message="Groups hold your spices and staples. Add one to start your list."
          ctaLabel="Add a group"
          onCtaPress={() => setSheet("new-group")}
        />
      ) : query.isError ? (
        <ErrorState title="Couldn't load your spices" onRetry={() => void query.refetch()} />
      ) : (
        <SpiceListSkeleton />
      )}
      <SpiceAddSheet
        open={sheet === "add"}
        onClose={() => setSheet(null)}
        list={list ?? []}
        onAdd={(name, groupId) => add(name, groupId, true)}
      />
      <SpiceNewGroupSheet
        open={sheet === "new-group"}
        onClose={() => setSheet(null)}
        list={list ?? []}
        onAdd={addNewGroup}
      />
    </View>
  );
}

function firstOpenIds(list: KitchenBasicsList): ReadonlySet<string> {
  const first = list.find((g) => g.name === FIRST_OPEN_GROUP) ?? list[0];
  return new Set(first ? [first.id] : []);
}
