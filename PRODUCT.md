# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Home cooks who share a kitchen and buy more food than they remember having. They open the app standing in the kitchen, often with one hand busy, to answer "what can I cook with this?" or to record what they just used. (Inferred: the README describes the features, not the people.)

## Product Purpose

FreshPlate tracks the food in a household's fridge, freezer and pantry, and suggests meals that can be cooked with it. It favors food that expires soon. Success means food gets eaten before it goes off, and the cook never finds out at the stove that an ingredient is missing. (Inferred: the success measure.)

## Positioning

Every ingredient in a suggested recipe maps to a food in this kitchen, apart from basics such as salt. When the meal is cooked, the app takes what was used out of stock.

## Operating Context

- A phone app built with Expo and React Native, used mostly on iPhone. (Inferred from the iOS-first instructions.)
- This branch runs the app in a browser at phone size, with made-up food. That is why the platform above is `web`.
- Making recipes takes about 20 to 30 seconds. (Inferred from the 6.5-second steps of the waiting screen and the 56-second timeout.)
- `landing/` is a separate web page for people who have never used the app.

## Capabilities and Constraints

- Inventory: add by hand or by barcode, amounts, storage location, expiry dates, sort, filter and search.
- Recipes: a feed of photographed cards, "More like this" and "Less like this", swipe right to cook, swipe left to discard with Undo, and a household cookbook of saved recipes.
- Cooking: a checklist of amounts, which are deducted when confirmed.
- Light and dark mode, Reduce Motion, screen readers and larger text are all supported today and must keep working.
- Terms used in the app: food, batch, household, saved recipes, household cookbook, use it up, used up, tossed.

## Brand Commitments

- Name: FreshPlate.
- The look is settled and is not up for change: the colors, type, spacing and corner sizes in `mobile/constants/theme.ts`, with Fraunces for headings, Inter for text, and a cream background with deep green.
- Voice: plain, short and practical.

## Evidence on Hand

- Photos in `mobile/demo/photos/` and `landing/src/photos/`, from Unsplash.
- Made-up food and recipes in `mobile/demo/` and `landing/src/sample.ts`.
- There are no testimonials, user counts, ratings or prices. Do not invent any.

## Product Principles

1. Food that expires soon comes first.
2. Never suggest something the kitchen can't make.
3. Every change to the kitchen can be undone. (Inferred from the Undo messages.)
4. Quick to use with one hand. (Inferred.)

## Accessibility & Inclusion

Text contrast of 4.5:1 (stated in the code), touch targets of at least 44 points, Reduce Motion, and screen reader labels on every control.
