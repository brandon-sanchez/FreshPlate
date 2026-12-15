import { StyleSheet, Text, View } from "react-native";
import { useState } from "react";
import { useRouter } from "expo-router";
import { useBottomTabBarHeight } from "@react-navigation/bottom-tabs";
import { useIsFocused } from "@react-navigation/native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Toast from "@/lib/toast";
import SegmentedControl from "@/components/SegmentedControl";
import BarcodeScanner from "@/components/BarcodeScanner";
import ItemForm from "@/components/ItemForm";
import { useTheme } from "@/hooks/useTheme";
import { useFoodCategories } from "@/hooks/useFoodCategories";
import { useInventoryItems } from "@/hooks/useInventoryItems";
import {
  addItemErrorToast,
  addItemSuccessToast,
  useAddItem,
} from "@/hooks/useAddItem";
import { fontSize } from "@/constants/theme";

type EntryMode = "Manual" | "Scan";

const ENTRY_MODES: EntryMode[] = ["Manual", "Scan"];

/** Shows the Add Item tab, where the person adds a food by typing it in or scanning its barcode. */
export default function AddItemScreen() {
  const { colors, fonts } = useTheme();
  const tabBarHeight = useBottomTabBarHeight();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const [mode, setMode] = useState<EntryMode>("Manual");

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          paddingTop: insets.top + 16,
          paddingHorizontal: 16,
          paddingBottom: 14,
          gap: 12,
          backgroundColor: colors.bg,
        }}
      >
        <Text
          style={[
            styles.title,
            { color: colors.text, fontFamily: fonts.display },
          ]}
        >
          Add Item
        </Text>
        <SegmentedControl
          options={ENTRY_MODES}
          selected={mode}
          onSelect={setMode}
          role="tab"
        />
      </View>

      {mode === "Manual" ? (
        <ManualForm tabBarHeight={tabBarHeight} />
      ) : (
        <View style={{ flex: 1, paddingBottom: tabBarHeight }}>
          {isFocused ? <BarcodeScanner /> : null}
        </View>
      )}
    </View>
  );
}

type ManualFormProps = {
  tabBarHeight: number;
};

function ManualForm({ tabBarHeight }: ManualFormProps) {
  const router = useRouter();
  const { data: categories } = useFoodCategories();
  const { data: lots } = useInventoryItems();
  const addItem = useAddItem();
  const [resetKey, setResetKey] = useState(0);

  return (
    <ItemForm
      key={resetKey}
      categories={categories}
      existingLots={lots}
      submitLabel="Add to inventory"
      submittingLabel="Adding…"
      isSubmitting={addItem.isPending}
      contentContainerStyle={{ paddingBottom: tabBarHeight + 24 }}
      onSubmit={(input) => {
        const addedName = input.name;
        addItem.mutate(
          { ...input, notes: null },
          {
            onSuccess: (result) => {
              setResetKey((k) => k + 1);
              Toast.show(addItemSuccessToast(result, addedName));
              router.push({
                pathname: "/(tabs)/inventory",
                params: { added: result.id },
              });
            },
            onError: (error) => {
              Toast.show(addItemErrorToast(error, addedName));
            },
          },
        );
      }}
    />
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fontSize.title,
    fontWeight: "600",
    letterSpacing: -0.4,
  },
});
