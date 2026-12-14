/**
 * Starter catalogue. Prices are ESTIMATES in US cents — the shopper confirms the
 * real shelf price in-store, and the final bill is adjusted (see README).
 * Edit freely; the list is only loaded into an empty database.
 */
export const SEED_PRODUCTS: {
  name: string;
  category: string;
  unit: string;
  priceCents: number;
  emoji: string;
}[] = [
  // Pantry
  { name: "Roller meal", category: "Pantry", unit: "10 kg", priceCents: 650, emoji: "🌽" },
  { name: "White rice", category: "Pantry", unit: "2 kg", priceCents: 300, emoji: "🍚" },
  { name: "Cooking oil", category: "Pantry", unit: "2 L", priceCents: 450, emoji: "🫗" },
  { name: "White sugar", category: "Pantry", unit: "2 kg", priceCents: 250, emoji: "🧂" },
  { name: "Cake flour", category: "Pantry", unit: "2 kg", priceCents: 220, emoji: "🌾" },
  { name: "Spaghetti", category: "Pantry", unit: "500 g", priceCents: 120, emoji: "🍝" },
  { name: "Baked beans", category: "Pantry", unit: "410 g tin", priceCents: 110, emoji: "🥫" },
  { name: "Peanut butter", category: "Pantry", unit: "400 g", priceCents: 280, emoji: "🥜" },
  { name: "Tea bags", category: "Pantry", unit: "100 pack", priceCents: 300, emoji: "🍵" },
  { name: "Salt", category: "Pantry", unit: "1 kg", priceCents: 80, emoji: "🧂" },

  // Fresh produce
  { name: "Tomatoes", category: "Fresh produce", unit: "1 kg", priceCents: 150, emoji: "🍅" },
  { name: "Onions", category: "Fresh produce", unit: "2 kg pocket", priceCents: 250, emoji: "🧅" },
  { name: "Potatoes", category: "Fresh produce", unit: "7.5 kg pocket", priceCents: 600, emoji: "🥔" },
  { name: "Bananas", category: "Fresh produce", unit: "1 kg", priceCents: 150, emoji: "🍌" },
  { name: "Apples", category: "Fresh produce", unit: "1.5 kg bag", priceCents: 350, emoji: "🍎" },
  { name: "Covo / leafy greens", category: "Fresh produce", unit: "bundle", priceCents: 50, emoji: "🥬" },
  { name: "Carrots", category: "Fresh produce", unit: "1 kg", priceCents: 120, emoji: "🥕" },

  // Meat & dairy
  { name: "Whole chicken", category: "Meat & dairy", unit: "approx. 1.5 kg", priceCents: 750, emoji: "🍗" },
  { name: "Beef stew", category: "Meat & dairy", unit: "1 kg", priceCents: 700, emoji: "🥩" },
  { name: "Eggs", category: "Meat & dairy", unit: "tray of 30", priceCents: 550, emoji: "🥚" },
  { name: "Fresh milk", category: "Meat & dairy", unit: "2 L", priceCents: 250, emoji: "🥛" },
  { name: "Cheddar cheese", category: "Meat & dairy", unit: "400 g", priceCents: 500, emoji: "🧀" },
  { name: "Yoghurt", category: "Meat & dairy", unit: "1 L", priceCents: 300, emoji: "🥣" },

  // Bakery
  { name: "Standard loaf", category: "Bakery", unit: "700 g", priceCents: 110, emoji: "🍞" },
  { name: "Bread rolls", category: "Bakery", unit: "6 pack", priceCents: 150, emoji: "🥖" },

  // Drinks
  { name: "Mineral water", category: "Drinks", unit: "5 L", priceCents: 150, emoji: "💧" },
  { name: "Fruit juice", category: "Drinks", unit: "2 L", priceCents: 350, emoji: "🧃" },
  { name: "Soft drink", category: "Drinks", unit: "2 L", priceCents: 200, emoji: "🥤" },

  // Household
  { name: "Dishwashing liquid", category: "Household", unit: "750 ml", priceCents: 200, emoji: "🧴" },
  { name: "Washing powder", category: "Household", unit: "2 kg", priceCents: 550, emoji: "🧺" },
  { name: "Toilet paper", category: "Household", unit: "9 rolls", priceCents: 450, emoji: "🧻" },
  { name: "Bath soap", category: "Household", unit: "4 pack", priceCents: 300, emoji: "🧼" },
  { name: "Toothpaste", category: "Household", unit: "100 ml", priceCents: 200, emoji: "🪥" },
];
