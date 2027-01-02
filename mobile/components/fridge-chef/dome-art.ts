import type { Drawing } from "@/components/fridge-chef/drawing";

const BOX = [-300, -540, 590, 560] as const;
const PIVOT = `transform="translate(-626 -689)"`;
const LEFT_SIDE =
  "M364 668Q360 668 360 664C350 505 468 378 630 385Q633 385 634 388C664 520 604 668 455 668H400C434 582 480 532 543 481C462 502 402 580 382 668Z";
const HAT =
  "M584 368V326A42 42 0 1 1 578 244A58 58 0 0 1 678 244A42 42 0 1 1 672 326V368Q628 360 584 368Z";

/** The logo's dark background, which also backs the lid against the celery wall. */
export const LOGO_DARK = "#1D211D";

/** The logo's dome lid with the chef hat on top. Its 0,0 point is the middle of the plate. */
export const DOME_LID: Drawing = {
  box: BOX,
  svg: `<g ${PIVOT}><path fill-rule="evenodd" fill="#C9EB92" d="${LEFT_SIDE}"/><path fill="#FFFFFF" d="M660 388C796 406 892 514 890 662Q890 668 884 668H561C660 596 686 490 660 388Z"/><path d="${HAT}" fill="#C9EB92"/><path d="M610 292L614 322M646 292L642 322" fill="none" stroke="${LOGO_DARK}" stroke-width="11" stroke-linecap="round"/></g>`,
};

/** A dark shape slightly larger than {@link DOME_LID}, to go behind it. */
export const DOME_BACKING: Drawing = {
  box: BOX,
  svg: `<g ${PIVOT} fill="${LOGO_DARK}" stroke="${LOGO_DARK}" stroke-width="46" stroke-linejoin="round"><path d="M364 668C350 505 468 378 630 385C796 406 892 514 886 668Z"/><path d="${HAT}"/></g>`,
};

/** The line under the logo's dome. */
export const DOME_PLATE: Drawing = {
  box: [-303, -2, 607, 46],
  svg: `<rect x="-303" y="0" width="607" height="42" rx="21" fill="#98A68A"/>`,
};
