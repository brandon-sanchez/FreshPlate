import type { Drawing } from "@/components/fridge-chef/drawing";

const NAVY = "#081A36";
const CREAM = "#FEF6EA";
const INK = `stroke="${NAVY}" stroke-linejoin="round" stroke-linecap="round"`;

function bowl(color: string, inside: string): Drawing {
  return {
    box: [-53, -39, 106, 82],
    svg: `<path fill="${color}" stroke-width="7" ${INK} d="M-40 0C-36 -32 36 -32 40 0Z"/>${inside}<path fill="#FFFDF6" stroke-width="8" ${INK} d="M-46 -2H46C44 24 24 36 0 36S-44 24 -46 -2Z"/>`,
  };
}

/** The foods the chef can cook with, each centered on 0,0 of the chef's drawing grid. */
export const FOOD_ART = {
  salmon: {
    box: [-69, -40, 138, 78],
    svg: `<path fill="#FF9776" stroke-width="9" ${INK} d="M-62 6C-60 -24 -18 -38 26 -32C56 -28 68 -8 60 12C50 30 -6 34 -40 28Q-62 24 -62 6Z"/><path fill="none" stroke="#FFD2BF" stroke-width="7" stroke-linecap="round" d="M-32 -12Q-20 2 -30 18M-4 -20Q8 -2 -2 18M26 -20Q38 -2 28 16"/>`,
  },
  chicken: {
    box: [-59, -43, 133, 102],
    svg: `<path fill="${CREAM}" stroke-width="8" ${INK} d="M24 10L48 26Q60 18 66 28Q70 38 60 42Q60 54 50 52Q40 48 42 38L18 24Z"/><path fill="#D98545" stroke-width="9" ${INK} d="M-52 -4C-54 -32 -24 -42 2 -32C28 -22 42 2 28 20C14 36 -46 30 -52 -4Z"/><path d="M-34 -8Q-28 -22 -12 -22" fill="none" stroke="#F0B27C" stroke-width="7" stroke-linecap="round"/>`,
  },
  steak: {
    box: [-61, -42, 121, 80],
    svg: `<path fill="#A9483C" stroke-width="9" ${INK} d="M-54 0C-56 -28 -24 -38 4 -34C36 -32 58 -14 52 8C46 30 20 22 2 28C-22 36 -52 28 -54 0Z"/><path fill="none" stroke="#E9A79B" stroke-width="7" stroke-linecap="round" d="M-34 2C-32 -14 -14 -18 4 -16M16 4Q28 2 32 -6"/>`,
  },
  egg: {
    box: [-60, -44, 121, 82],
    svg: `<path fill="#fff" stroke-width="8" ${INK} d="M-52 6C-58 -16 -34 -24 -22 -30C-4 -42 18 -36 30 -28C48 -26 60 -10 52 6C48 24 26 22 12 28C-8 36 -22 24 -34 24Q-48 22 -52 6Z"/><circle cx="0" cy="-4" r="17" fill="#FFC22E" stroke-width="6" ${INK}/><path d="M-7 -9Q-4 -14 2 -14" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round"/>`,
  },
  tofu: {
    box: [-45, -39, 92, 84],
    svg: `<path fill="#FFFDF6" stroke-width="8" ${INK} d="M-38 -12L2 -32L40 -14V18L0 38L-38 18Z"/><path fill="none" stroke-width="6" ${INK} d="M-38 -12L0 6L40 -14M0 6V38"/><path fill="#E9DFC6" d="M5 10L35 -5V15L5 30Z"/>`,
  },
  greens: {
    box: [-32, -51, 64, 104],
    svg: `<path fill="#5FAE57" stroke-width="8" ${INK} d="M0 34C-34 12 -32 -24 0 -44C32 -24 34 12 0 34Z"/><path stroke-width="6" ${INK} fill="none" d="M0 46V-16M0 8L-12 -4M0 8L12 -4"/>`,
  },
  broccoli: {
    box: [-46, -45, 91, 86],
    svg: `<path fill="#9CCB6B" stroke-width="7" ${INK} d="M-10 2H12L16 34H-12Z"/><path fill="#4FA24F" stroke-width="8" ${INK} d="M-32 8C-46 -2 -38 -22 -24 -22C-20 -42 14 -44 20 -24C38 -26 44 -2 30 8Q0 16 -32 8Z"/><path d="M-12 -10h0.1M8 -18h0.1M16 -4h0.1" stroke="#8FD08A" stroke-width="8" stroke-linecap="round"/>`,
  },
  mushroom: {
    box: [-43, -45, 86, 85],
    svg: `<path fill="${CREAM}" stroke-width="7" ${INK} d="M-11 2H11L14 28Q0 38 -14 28Z"/><path fill="#C98A5B" stroke-width="8" ${INK} d="M-36 6C-38 -28 -16 -38 0 -38S38 -28 36 6Q0 14 -36 6Z"/><path d="M-16 -18Q-10 -26 -2 -26" fill="none" stroke="#E9BE97" stroke-width="6" stroke-linecap="round"/>`,
  },
  tomato: {
    box: [-35, -43, 70, 78],
    svg: `<circle r="28" fill="#F4513C" stroke-width="8" ${INK}/><path fill="#5FAE57" stroke-width="5" ${INK} d="M0 -14L-14 -24L-3 -24L0 -36L5 -24L15 -24Z"/>`,
  },
  carrot: {
    box: [-23, -65, 50, 118],
    svg: `<path fill="#5FAE57" stroke-width="6" ${INK} d="M0 -30L-14 -50L-2 -42L4 -58L8 -42L20 -48L10 -30Z"/><path fill="#FF8F3A" stroke-width="8" ${INK} d="M-15 -26Q2 -40 20 -26Q18 14 4 44Q0 48 -4 44Q-18 10 -15 -26Z"/><path d="M-10 -6H0M6 10H12" stroke-width="5" ${INK}/>`,
  },
  pepper: {
    box: [-41, -51, 83, 94],
    svg: `<path fill="#5FAE57" stroke-width="7" ${INK} d="M-7 -24L-4 -44H8L7 -24Z"/><path fill="#F4513C" stroke-width="8" ${INK} d="M0 -22C14 -36 38 -26 34 0C32 24 22 38 10 36Q0 30 -10 36C-22 38 -32 24 -34 0C-38 -26 -14 -36 0 -22Z"/><path d="M-20 -8Q-22 6 -16 18" fill="none" stroke="#FF9A85" stroke-width="7" stroke-linecap="round"/>`,
  },
  potato: {
    box: [-51, -38, 101, 76],
    svg: `<path fill="#D9A566" stroke-width="8" ${INK} d="M-44 4C-46 -22 -20 -34 6 -30C34 -28 46 -8 42 10C38 30 10 34 -14 30Q-42 28 -44 4Z"/><path d="M-18 -8h0.1M8 -14h0.1M20 8h0.1M-10 14h0.1" stroke="#9C6B36" stroke-width="8" stroke-linecap="round"/>`,
  },
  onion: {
    box: [-43, -51, 86, 94],
    svg: `<path fill="#C77BA6" stroke-width="8" ${INK} d="M0 -44C4 -30 36 -24 36 4C36 26 18 36 0 36S-36 26 -36 4C-36 -24 -4 -30 0 -44Z"/><path d="M-4 -22C-20 -8 -20 14 -10 26M6 -22C20 -8 20 14 10 26" fill="none" stroke="#F0C4DC" stroke-width="5" stroke-linecap="round"/>`,
  },
  avocado: {
    box: [-38, -49, 75, 96],
    svg: `<path fill="#3F7D3F" stroke-width="8" ${INK} d="M0 -42C16 -42 18 -22 26 -6C40 24 20 40 0 40S-40 24 -26 -6C-18 -22 -16 -42 0 -42Z"/><path fill="#DDEB9A" d="M0 -31C9 -31 11 -16 18 -2C28 20 14 30 0 30S-28 20 -18 -2C-11 -16 -9 -31 0 -31Z"/><circle cy="10" r="13" fill="#A9683A" stroke-width="6" ${INK}/>`,
  },
  lemon: {
    box: [-40, -40, 80, 80],
    svg: `<circle r="33" fill="#FFD84D" stroke-width="8" ${INK}/><circle r="21" fill="#FFF0A8"/><path stroke="#FFD84D" stroke-width="5" d="M0 -21V21M-18 -10L18 10M-18 10L18 -10"/>`,
  },
  cheese: {
    box: [-53, -41, 104, 76],
    svg: `<path fill="#FFC73D" stroke-width="8" ${INK} d="M-46 6L24 -34Q44 -26 44 0V28H-46Z"/><path d="M-46 6H44" stroke-width="7" ${INK}/><circle cx="-16" cy="18" r="5" fill="#D9951B"/><circle cx="18" cy="17" r="6" fill="#D9951B"/>`,
  },
  bread: {
    box: [-49, -45, 98, 86],
    svg: `<path fill="#E9B872" stroke-width="8" ${INK} d="M-32 34V-4C-50 -14 -42 -38 -20 -38H20C42 -38 50 -14 32 -4V34Z"/><path fill="#FBE6BF" d="M-22 25V-8C-34 -16 -28 -28 -16 -28H16C28 -28 34 -16 22 -8V25Z"/>`,
  },
  banana: {
    box: [-51, -32, 104, 66],
    svg: `<path fill="#FFD84D" stroke-width="8" ${INK} d="M-44 -22Q-36 -28 -30 -20C-16 6 12 12 40 -4L46 6C26 40 -30 36 -44 -22Z"/><path d="M-24 4C-10 20 10 22 28 14" fill="none" stroke="#FFF0A8" stroke-width="5" stroke-linecap="round"/>`,
  },
  blueberries: {
    box: [-42, -42, 85, 78],
    svg: `<circle cx="-16" cy="6" r="19" fill="#5468C7" stroke-width="7" ${INK}/><circle cx="17" cy="10" r="19" fill="#5468C7" stroke-width="7" ${INK}/><circle cx="2" cy="-16" r="19" fill="#6D80DA" stroke-width="7" ${INK}/><path d="M-4 -18L2 -13L8 -18" fill="none" stroke-width="5" ${INK}/>`,
  },
  strawberry: {
    box: [-38, -47, 77, 92],
    svg: `<path fill="#F4513C" stroke-width="8" ${INK} d="M0 38C-22 28 -36 4 -30 -12C-24 -26 24 -26 30 -12C36 4 22 28 0 38Z"/><path fill="#5FAE57" stroke-width="6" ${INK} d="M0 -12L-22 -20L-8 -26L0 -40L8 -26L22 -20Z"/><path d="M-12 4h0.1M12 4h0.1M0 18h0.1" stroke="#FFD2BF" stroke-width="7" stroke-linecap="round"/>`,
  },
  pancake: {
    box: [-95, -30, 190, 60],
    svg: `<path fill="#C97B33" stroke-width="10" ${INK} d="M-88 0C-88 30 88 30 88 0Z"/><ellipse cx="0" cy="-3" rx="88" ry="20" fill="#F2B45C" stroke-width="9" ${INK}/><path fill="#FFE58A" stroke-width="6" ${INK} d="M-18 -10L6 -18L24 -8L0 2Z"/>`,
  },
  beans: bowl(
    "#E8BE73",
    '<path d="M-20 -8h0.1M0 -14h0.1M20 -8h0.1" stroke="#B98A3E" stroke-width="9" stroke-linecap="round"/>',
  ),
  rice: bowl(
    "#FFFFFF",
    '<path d="M-18 -10L-12 -8M0 -16L6 -14M16 -8L22 -10" stroke="#C9C3B4" stroke-width="6" stroke-linecap="round"/>',
  ),
  pasta: bowl(
    "#FFD98A",
    '<path d="M-22 -6Q-10 -20 2 -8T24 -8" fill="none" stroke="#D99A35" stroke-width="6" stroke-linecap="round"/>',
  ),
  yogurt: bowl(
    "#FFFFFF",
    '<path d="M-16 -8Q0 -22 14 -10" fill="none" stroke="#D5DCE8" stroke-width="6" stroke-linecap="round"/>',
  ),
  oats: bowl(
    "#E3C79A",
    '<path d="M-18 -8L-12 -10M2 -14L8 -12M18 -6L24 -8" stroke="#AD8448" stroke-width="7" stroke-linecap="round"/>',
  ),
} as const satisfies Record<string, Drawing>;

/** A food with its own drawing in {@link FOOD_ART}. */
export type FoodArt = keyof typeof FOOD_ART;
