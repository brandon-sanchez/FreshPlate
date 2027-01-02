import { View, Text, Pressable, Modal, ScrollView } from "react-native";
import { useTheme } from "@/hooks/useTheme";
import { fontSize } from "@/constants/theme";

type PickerModalProps = {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: string[];
  onSelect: (option: string) => void;
};

/** Shows a bottom sheet of options. Picking one calls `onSelect`, then `onClose`. */
function PickerModal({
  visible,
  onClose,
  title,
  options,
  onSelect,
}: PickerModalProps) {
  const { colors, fonts, spacing } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="slide">
      <View style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.4)" }}>
        <View
          style={{
            backgroundColor: colors.surface,
            borderTopLeftRadius: 16,
            borderTopRightRadius: 16,
            paddingHorizontal: spacing.xxl,
            paddingTop: spacing.xl,
            paddingBottom: 40,
            maxHeight: "70%",
          }}
        >
          <Text
            style={{
              fontSize: fontSize.heading,
              fontFamily: fonts.bodyStrong,
              color: colors.text,
              marginBottom: spacing.lg,
            }}
          >
            {title}
          </Text>
          <ScrollView>
            {options.map((option) => (
              <Pressable
                style={{
                  paddingVertical: spacing.rowPad,
                  borderBottomWidth: 1,
                  borderBottomColor: colors.border,
                }}
                key={option}
                onPress={() => {
                  onSelect(option);
                  onClose();
                }}
              >
                <Text style={{ fontFamily: fonts.body, fontSize: fontSize.body, color: colors.text }}>{option}</Text>
              </Pressable>
            ))}
          </ScrollView>

          <Pressable
            style={{ alignItems: "center", paddingVertical: spacing.lg, marginTop: spacing.sm }}
            onPress={onClose}
          >
            <Text style={{ fontFamily: fonts.body, fontSize: fontSize.body, color: colors.textMuted }}>{`Close`}</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

export default PickerModal;
