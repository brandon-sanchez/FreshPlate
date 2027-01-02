import { useState, type ReactNode } from "react";
import { useIsFocused } from "expo-router/react-navigation";

/**
 * Renders a tab's screen from the first time the cook opens that tab, and
 * keeps it mounted after. iOS mounts every tab at launch, and a list that is
 * mounted but unseen could ask for photos that cost money to generate.
 */
export default function FirstVisit({ children }: { children: ReactNode }) {
  const isFocused = useIsFocused();
  const [visited, setVisited] = useState(isFocused);
  if (isFocused && !visited) setVisited(true);
  return visited ? children : null;
}
