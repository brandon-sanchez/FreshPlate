import { useMemo, type ReactNode } from "react";
import { useRouter } from "expo-router";
import { resolveHomeLayout, visibleHomeRows } from "@/lib/home-layout";
import type { HomeData } from "@/components/home/home-data";
import { HOME_CARDS, HOME_ROWS } from "@/components/home/home-registry";
import HomeRow from "@/components/home/home-row";

/** Props for {@link HomeRows}. */
export type HomeRowsProps = {
  data: HomeData;
  /** The user's stored `home_layouts.layout`, or `null` for the default layout. */
  savedLayout: unknown;
  /** Shown instead of the rows when none of them has anything to show. */
  empty: ReactNode;
};

/**
 * Draws Home's registered rows in the user's order, skipping hidden rows and
 * rows with no visible card that has content.
 */
export default function HomeRows({ data, savedLayout, empty }: HomeRowsProps) {
  const router = useRouter();
  const rows = useMemo(
    () =>
      visibleHomeRows(
        resolveHomeLayout(HOME_ROWS, HOME_CARDS, savedLayout),
        (card) => card.hasContent?.(data) ?? true,
      ),
    [data, savedLayout],
  );

  if (rows.length === 0) return <>{empty}</>;
  return (
    <>
      {rows.map(({ row, cards }) => (
        <HomeRow
          key={row.id}
          title={row.title}
          titleHidden={row.titleHidden}
          action={
            row.action && {
              label: row.action.label,
              onPress: () => router.push(row.action!.href),
            }
          }
          cards={cards.map(({ id, width, edgeToEdge, Card }) => ({
            key: id,
            width,
            edgeToEdge,
            node: <Card data={data} />,
          }))}
        />
      ))}
    </>
  );
}
