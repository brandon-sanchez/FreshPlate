import { Leaf } from "lucide-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FlatList,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type TextStyle,
  type ViewToken,
} from "react-native";
import GeneratedPhoto from "@/components/generated-photo";
import { useKitchenBasicImage } from "@/hooks/useKitchenBasicImage";
import { useTheme } from "@/hooks/useTheme";
import type { KitchenBasic } from "@/lib/kitchen-basics";
import { fontSize, lineHeight, radius } from "@/constants/theme";

/** Side of one round picture, in points. */
export const SPICE_PICTURE_SIZE = 64;

const MAX_NAME_WIDTH = 2 * SPICE_PICTURE_SIZE;
const NAME_LINES = 2;
const VIEWABILITY = { itemVisiblePercentThreshold: 15 };

type SpicePicturesProps = {
  /** The items to show, first to last. */
  basics: readonly KitchenBasic[];
  /**
   * Whether the row itself is on screen. The first request for a picture may
   * start a paid generation, so none is made while this is `false`.
   */
  onScreen: boolean;
};

/**
 * Renders a row of round pictures that scrolls sideways, each over its name.
 * A picture is requested only while it is in view. The row scrolls back to the
 * start when its first item changes.
 */
export default function SpicePictures({ basics, onScreen }: SpicePicturesProps) {
  const listRef = useRef<FlatList<KitchenBasic>>(null);
  const [idsInView, setIdsInView] = useState<ReadonlySet<string>>(new Set());
  const trackInView = useCallback(
    ({ viewableItems }: { viewableItems: ViewToken<KitchenBasic>[] }) =>
      setIdsInView(new Set(viewableItems.map(({ item }) => item.id))),
    [],
  );
  const firstId = basics[0]?.id;
  useEffect(() => {
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  }, [firstId]);

  return (
    <View
      accessible
      accessibilityLabel={`What you have: ${basics.map((b) => b.name).join(", ")}`}
    >
      <FlatList
        ref={listRef}
        extraData={idsInView}
        viewabilityConfig={VIEWABILITY}
        onViewableItemsChanged={trackInView}
        horizontal
        showsHorizontalScrollIndicator={false}
        data={basics}
        keyExtractor={(basic) => basic.id}
        contentContainerStyle={styles.row}
        renderItem={({ item }) => (
          <SpicePicture basic={item} enabled={onScreen && idsInView.has(item.id)} />
        )}
      />
    </View>
  );
}

function SpicePicture({ basic, enabled }: { basic: KitchenBasic; enabled: boolean }) {
  const { colors } = useTheme();
  const { fontScale } = useWindowDimensions();
  const image = useKitchenBasicImage(basic, { enabled });
  const textScale = Math.max(1, fontScale);
  return (
    <View
      style={[
        styles.item,
        { minWidth: SPICE_PICTURE_SIZE * textScale, maxWidth: MAX_NAME_WIDTH * textScale },
      ]}
    >
      <GeneratedPhoto
        image={image}
        placeholder={<Leaf size={24} color={colors.accent} />}
        testIDPrefix="spice-picture"
        style={[
          styles.picture,
          { backgroundColor: colors.accentSoft, borderColor: colors.photoOutline },
        ]}
      />
      <PictureName id={basic.id} name={basic.name} fontScale={fontScale} />
    </View>
  );
}

/**
 * React Native breaks a word that is wider than its line, so a one-word name
 * gets a single line and is cut short instead.
 */
function PictureName({ id, name, fontScale }: { id: string; name: string; fontScale: number }) {
  const { colors, fonts } = useTheme();
  const words = name.trim().split(/\s+/);
  const text = [styles.nameText, { color: colors.text, fontFamily: fonts.body }];
  return (
    <View
      testID={`spice-name-${id}`}
      style={[styles.name, { height: NAME_LINES * lineHeight.label * fontScale }]}
    >
      <WidestWordSizer words={words} style={text} />
      <Text numberOfLines={words.length > 1 ? NAME_LINES : 1} style={[text, styles.shownName]}>
        {name}
      </Text>
    </View>
  );
}

function WidestWordSizer({ words, style }: { words: string[]; style: StyleProp<TextStyle> }) {
  return (
    <Text aria-hidden style={[style, styles.widestWord]}>
      {words.join("\n")}
    </Text>
  );
}

const styles = StyleSheet.create({
  row: { gap: 16, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 26 },
  item: { alignItems: "center", gap: 6 },
  picture: {
    width: SPICE_PICTURE_SIZE,
    height: SPICE_PICTURE_SIZE,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
  },
  name: { alignSelf: "stretch" },
  nameText: { fontSize: fontSize.label, lineHeight: lineHeight.label, textAlign: "center" },
  widestWord: { height: 0, opacity: 0 },
  shownName: { position: "absolute", top: 0, left: 0, right: 0 },
});
