import { View } from "react-native";
import { useState } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useIsFocused } from "expo-router/react-navigation";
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

type EntryMode = "Manual" | "Scan";

const ENTRY_MODES: EntryMode[] = ["Manual", "Scan"];

/**
 * Shows the Add item screen, where the person adds a food by typing it in or
 * scanning its barcode. The `mode=scan` query param opens it on the scanner.
 */
export default function AddItemScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const isFocused = useIsFocused();
  const router = useRouter();
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: EntryMode = params.mode === "scan" ? "Scan" : "Manual";

  return (
    <View style={{ flex: 1, backgroundColor: colors.bg }}>
      <View
        style={{
          paddingTop: 8,
          paddingHorizontal: 16,
          paddingBottom: 14,
        }}
      >
        <SegmentedControl
          options={ENTRY_MODES}
          selected={mode}
          onSelect={(next) => router.setParams({ mode: next === "Scan" ? "scan" : undefined })}
          role="tab"
        />
      </View>

      {mode === "Manual" ? (
        <ManualForm bottomInset={insets.bottom} />
      ) : (
        <View style={{ flex: 1, paddingBottom: insets.bottom }}>
          {isFocused ? <BarcodeScanner /> : null}
        </View>
      )}
    </View>
  );
}

type ManualFormProps = {
  bottomInset: number;
};

function ManualForm({ bottomInset }: ManualFormProps) {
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
      contentContainerStyle={{ paddingBottom: bottomInset + 24 }}
      onSubmit={(input) => {
        const addedName = input.name;
        addItem.mutate(
          { ...input, notes: null },
          {
            onSuccess: (result) => {
              setResetKey((k) => k + 1);
              Toast.show(addItemSuccessToast(result, addedName));
              router.dismissTo({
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
