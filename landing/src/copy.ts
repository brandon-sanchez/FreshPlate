/** Every word on the page. The words are final; how they are laid out is not. */
export const copy = {
  brand: "FreshPlate",
  nav: { try: "Try it", how: "How it works", code: "Code on GitHub" },
  hero: {
    title: "Cook what's already in your fridge",
    text: "FreshPlate keeps track of the food you have and when it goes off, then suggests meals you can make with it tonight.",
    action: "Try it with a sample fridge",
  },
  try: {
    title: "What's in your fridge?",
    text: "Pick a few foods. The meals change as you go, and food that expires soonest comes first.",
    countNone: "Nothing picked yet",
    countOne: "1 food picked",
    countMany: "{n} foods picked",
    clear: "Clear",
    results: "What you can cook",
    uses: "Uses up",
    minutes: "{n} min",
    missing: "Add {food} to make this",
    empty: "Pick two or more foods to see a meal.",
    noMatch: "No meal fits those foods yet. Add one more.",
    note: "This sample has 10 foods and 8 recipes. The app writes new recipes for your own kitchen.",
    today: "Use today",
    oneDay: "1 day left",
    days: "{n} days left",
  },
  how: {
    title: "How it works",
    steps: [
      { title: "Add your food", text: "Scan a barcode or type a name. FreshPlate suggests how long it will keep, based on USDA guidance." },
      { title: "See what needs using", text: "Food that expires soon moves to the top, so you find the spinach before it turns." },
      { title: "Get meals you can make", text: "Every ingredient in a recipe matches something in your kitchen, apart from basics such as salt and oil." },
      { title: "Cook, and your list updates", text: "Check the amounts when you finish. FreshPlate takes what you used off your list." },
    ],
  },
  details: {
    title: "Made for a shared kitchen",
    items: [
      { title: "More like this, less like this", text: "Tell it what you think of a recipe and the next ones change." },
      { title: "One list for the household", text: "Everyone at home sees the same food and the same saved recipes." },
      { title: "Undo", text: "Marked the wrong thing as finished? Put it back with one tap." },
    ],
  },
  closing: {
    title: "Dinner might already be in there",
    text: "Pick a few foods and see what comes up.",
    action: "Try the sample fridge",
  },
  footer: { note: "FreshPlate is a personal project. The food and recipes on this page are made up.", code: "See the code on GitHub" },
} as const;

/** Where the GitHub links go. */
export const codeUrl = "https://github.com/brandon-sanchez/FreshPlate";
