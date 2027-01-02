import type { Drawing } from "@/components/fridge-chef/drawing";

const NAVY = "#081A36";
const INK = `stroke="${NAVY}" stroke-linejoin="round" stroke-linecap="round"`;
const CREAM = "#FEF6EA";
const MINT = "#73D0AC";
const WOOD = "#F0A355";
const CORAL = "#FF6F5E";
const OUTLINE = `stroke-width="11" ${INK}`;

/** The ink color of the chef's outlines, arms and hands. */
export const CHEF_INK = NAVY;

/** The chef's movable parts. The tools and the pan have their grip or rim center at 0,0. */
export const CHEF_ART = {
  body: {
    box: [122, 160, 273, 392],
    svg: `<g fill="${NAVY}"><rect x="146" y="505" width="54" height="39" rx="17"/><rect x="315" y="505" width="54" height="39" rx="17"/></g><path fill="${CREAM}" ${OUTLINE} d="M130 340H387V478Q387 516 349 516H168Q130 516 130 478Z"/><path fill="${CREAM}" ${OUTLINE} d="M130 210Q130 181 166 176Q260 160 352 176Q387 181 387 210V330Q387 338 380 338Q259 346 137 334Q130 333 130 326Z"/><g fill="${CREAM}" stroke-width="9" ${INK}><rect x="151" y="230" width="21" height="82" rx="10.5"/><rect x="151" y="388" width="21" height="86" rx="10.5"/></g><g fill="${MINT}" stroke-width="9" ${INK}><path stroke-width="8" d="M146 340Q260 346 376 340Q340 374 280 371Q185 373 146 340Z"/><path d="M268 366C240 376 226 396 231 418C260 420 280 400 278 372ZM288 366C316 376 336 396 331 414C306 422 284 400 279 372Z"/><circle cx="278" cy="357" r="17"/></g>`,
  },
  hat: {
    box: [130, 15, 271, 168],
    svg: `<g><path fill="${CREAM}" ${OUTLINE} d="M190 176L183 141C155 142 136 120 137 94C138 62 168 44 207 57C218 34 240 22 266 22C292 22 314 36 324 58C360 44 394 66 394 99C394 126 372 146 342 142L336 176Q263 164 190 176Z"/><path fill="none" stroke-width="9" ${INK} d="M197 122L207 142M247 108L250 138M301 111L292 138M342 142L341 131"/></g>`,
  },
  spatula: {
    box: [-51, -152, 102, 218],
    svg: `<path fill="${CREAM}" stroke-width="10" ${INK} d="M-12 52V-50Q-38 -52 -40 -78L-44 -126Q-44 -144 -26 -145L26 -145Q44 -144 44 -126L40 -78Q38 -52 12 -50V52Q0 66 -12 52Z"/><path stroke-width="9" ${INK} d="M-20 -122V-86M0 -122V-86M20 -122V-86"/>`,
  },
  panHandle: {
    box: [119, -32, 147, 71],
    svg: `<path fill="${WOOD}" ${OUTLINE} d="M128 6L237 -24Q256 -28 259 -14T246 6L126 32Z"/>`,
  },
  panBack: {
    box: [-139, -33, 278, 67],
    svg: `<ellipse cx="0" cy="0" rx="132" ry="26.4" fill="#2B3A4F" ${OUTLINE}/>`,
  },
  panFront: {
    box: [-139, -7, 278, 75],
    svg: `<path fill="#50627A" ${OUTLINE} d="M-132 0C-126 44.9 -95 58.1 -66 60.7H66C95 58.1 126 44.9 132 0C132 35.6 -132 35.6 -132 0Z"/>`,
  },
} as const satisfies Record<string, Drawing>;

const FACE_BOX = [184, 184, 182, 152] as const;

/** What the chef's face shows: content, watching the pan, watching a toss, or sorry. */
export type ChefFace = "happy" | "down" | "up" | "sad";

/**
 * The chef's faces. `eyes` are drawn apart so they can blink, and `null` where
 * the face keeps its eyes still.
 */
export const CHEF_FACES: Record<
  ChefFace,
  { features: Drawing; eyes: Drawing | null }
> = {
  happy: {
    features: {
      box: FACE_BOX,
      svg: `<path fill="none" stroke-width="10" ${INK} d="M207 207Q216 197 228 203M319 203Q331 197 340 207"/><path fill="${NAVY}" d="M204 260C202 216 249 214 250 260Q227 246 204 260ZM300 260C301 214 348 216 346 260Q323 246 300 260Z"/><circle cx="234" cy="239" r="6.5" fill="#fff"/><circle cx="330" cy="239" r="6.5" fill="#fff"/><path fill="${NAVY}" d="M242 269H308Q314 269 314 276C312 306 297 326 275 326S238 306 236 276Q236 269 242 269Z"/><path fill="${CORAL}" d="M251 307C262 287 288 287 299 307C293 315 285 319 275 319S257 315 251 307Z"/>`,
    },
    eyes: null,
  },
  down: {
    features: {
      box: FACE_BOX,
      svg: `<path fill="none" stroke-width="9" ${INK} d="M204 211Q216 202 230 209M313 209Q327 202 339 211"/><path fill="none" stroke-width="9" ${INK} d="M248 287Q271 304 294 287"/>`,
    },
    eyes: {
      box: FACE_BOX,
      svg: `<ellipse cx="222" cy="250" rx="17" ry="19" fill="${NAVY}"/><ellipse cx="321" cy="250" rx="17" ry="19" fill="${NAVY}"/><circle cx="220" cy="259" r="6" fill="#fff"/><circle cx="319" cy="259" r="6" fill="#fff"/>`,
    },
  },
  up: {
    features: {
      box: FACE_BOX,
      svg: `<path fill="none" stroke-width="9" ${INK} d="M204 202Q216 190 230 198M313 198Q327 190 339 202"/><path fill="${NAVY}" d="M242 277H300Q305 277 304 284C301 306 288 316 271 316S240 306 238 284Q237 277 242 277Z"/><path fill="${CORAL}" d="M253 302Q271 286 289 302Q282 311 271 311T253 302Z"/>`,
    },
    eyes: {
      box: FACE_BOX,
      svg: `<ellipse cx="222" cy="243" rx="17" ry="20" fill="${NAVY}"/><ellipse cx="321" cy="243" rx="17" ry="20" fill="${NAVY}"/><circle cx="226" cy="234" r="6.5" fill="#fff"/><circle cx="325" cy="234" r="6.5" fill="#fff"/>`,
    },
  },
  sad: {
    features: {
      box: FACE_BOX,
      svg: `<path fill="none" stroke-width="9" ${INK} d="M203 214Q216 200 231 197M312 197Q327 200 340 214"/><path fill="none" stroke-width="9" ${INK} d="M248 300Q271 282 294 300"/>`,
    },
    eyes: {
      box: FACE_BOX,
      svg: `<ellipse cx="222" cy="250" rx="17" ry="19" fill="${NAVY}"/><ellipse cx="321" cy="250" rx="17" ry="19" fill="${NAVY}"/><circle cx="226" cy="243" r="6" fill="#fff"/><circle cx="325" cy="243" r="6" fill="#fff"/>`,
    },
  },
};
