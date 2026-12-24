import React from "react";
import { Alert } from "react-native";
import { fireEvent, render } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

const mockPush = jest.fn();
jest.mock("expo-router", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@react-navigation/bottom-tabs", () => ({ useBottomTabBarHeight: () => 0 }));
const mockAuth = {
  user: null as { email?: string } | null,
  signOut: jest.fn(),
};
jest.mock("@/stores/auth", () => ({
  useAuthStore: (selector: (s: object) => unknown) => selector(mockAuth),
  firstNameFromMetadata: () => null,
}));
const mockDeleteAccount = { mutate: jest.fn(), isPending: false };
jest.mock("@/hooks/useDeleteAccount", () => ({
  useDeleteAccount: () => mockDeleteAccount,
}));
const mockProfile = { data: undefined as { display_name: string } | undefined };
jest.mock("@/hooks/useProfile", () => ({
  useProfile: () => mockProfile,
  firstNameFromProfile: (name: string | null | undefined) =>
    name?.trim().split(/\s+/)[0] ?? null,
}));
const mockSpices = { data: undefined as object[] | undefined };
jest.mock("@/hooks/useKitchenBasicsList", () => ({ useKitchenBasicsList: () => mockSpices }));

import ProfileScreen from "@/app/(tabs)/profile";

function renderProfile() {
  return render(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, width: 390, height: 844 },
        insets: { top: 44, right: 0, bottom: 34, left: 0 },
      }}
    >
      <ProfileScreen />
    </SafeAreaProvider>,
  );
}

describe("ProfileScreen", () => {
  beforeEach(() => {
    mockAuth.user = null;
    mockAuth.signOut.mockReset();
    mockDeleteAccount.mutate.mockReset();
    mockDeleteAccount.isPending = false;
    mockProfile.data = undefined;
    mockSpices.data = undefined;
    mockPush.mockReset();
  });

  it("shows the person's name and only a masked email", () => {
    mockAuth.user = { email: "brandonsanchez5051@gmail.com" };
    mockProfile.data = { display_name: "Brandon Sanchez" };

    const screen = renderProfile();

    expect(screen.getByText("Brandon Sanchez")).toBeTruthy();
    expect(screen.getByText("b•••@gmail.com")).toBeTruthy();
    expect(screen.queryByText(/brandonsanchez5051/)).toBeNull();
  });

  it("shows no development copy or sections that aren't built", () => {
    const screen = renderProfile();

    for (const text of [
      /phase/i,
      /placeholder/i,
      /coming/i,
      /for now/i,
      /taste profile/i,
      /dietary/i,
      /household/i,
      /expiration alerts/i,
    ]) {
      expect(screen.queryByText(text)).toBeNull();
    }
  });

  it("signs out after the person confirms", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = renderProfile();

    fireEvent.press(screen.getByRole("button", { name: "Sign out" }));
    const buttons = alert.mock.calls[0][2] ?? [];
    void buttons.find((button) => button.text === "Sign out")?.onPress?.();

    expect(mockAuth.signOut).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("deletes the account only after the person confirms", () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = renderProfile();

    fireEvent.press(screen.getByRole("button", { name: "Delete account" }));
    const [title, message, buttons = []] = alert.mock.calls[0];
    expect(title).toBe("Delete account?");
    expect(message).toMatch(/can't be undone/);
    buttons.find((button) => button.text === "Cancel")?.onPress?.();
    expect(mockDeleteAccount.mutate).not.toHaveBeenCalled();

    buttons.find((button) => button.text === "Delete account")?.onPress?.();
    expect(mockDeleteAccount.mutate).toHaveBeenCalledTimes(1);
    alert.mockRestore();
  });

  it("can't start a second deletion while one runs", () => {
    mockDeleteAccount.isPending = true;
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const screen = renderProfile();

    fireEvent.press(screen.getByText("Deleting…"));

    expect(screen.queryByRole("button", { name: "Delete account" })).toBeNull();
    expect(alert).not.toHaveBeenCalled();
    alert.mockRestore();
  });

  it("says how many spices are on hand and opens their list", () => {
    mockSpices.data = [
      { id: "g1", name: "Herbs", basics: [{ id: "a", name: "Thyme", onHand: true }] },
      {
        id: "g2",
        name: "Sauces",
        basics: [
          { id: "b", name: "Soy sauce", onHand: true },
          { id: "c", name: "Honey", onHand: false },
        ],
      },
    ];
    const screen = renderProfile();

    fireEvent.press(screen.getByRole("button", { name: "Spices and staples, 2 on hand" }));

    expect(screen.getByText("2")).toBeTruthy();
    expect(mockPush).toHaveBeenCalledWith("/spices");
  });

  it("still opens the spice list when its count can't load", () => {
    const screen = renderProfile();

    fireEvent.press(screen.getByRole("button", { name: "Spices and staples" }));

    expect(mockPush).toHaveBeenCalledWith("/spices");
  });
});
