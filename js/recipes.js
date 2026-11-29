// Preset recipe library for the Touchless Kitchen Interface prototype.
// Names, order and total times follow the Design A wireframe
// (05_Project_Design_Report/figures/draw_wireframes_v2.py, screen_A1).
// Pure data + pure helpers: no DOM, safe to import under Node.

const ACCENT = '#D9480F';

// Shared SVG wrapper: neutral greys + one accent, viewBox 0 0 120 90.
const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" role="img" aria-hidden="true">` +
  `<rect width="120" height="90" rx="8" fill="#F1F1F1"/>${body}</svg>`;

// A plate seen from above-ish, used by several dishes.
const plate = '<ellipse cx="60" cy="56" rx="44" ry="20" fill="#FFFFFF" stroke="#A0A0A0" stroke-width="2"/>';
const bowl =
  '<path d="M18 44 h84 a42 34 0 0 1 -84 0 z" fill="#FFFFFF" stroke="#A0A0A0" stroke-width="2"/>' +
  '<rect x="44" y="76" width="32" height="5" rx="2.5" fill="#A0A0A0"/>';

export const RECIPES = [
  {
    id: 'fried-rice',
    name: 'Fried Rice',
    minutes: 15,
    servings: 2,
    difficulty: 'Easy',
    tags: ['quick', 'rice', 'stir-fry'],
    ingredients: [
      { name: 'Cooked rice', qty: '2 bowls' },
      { name: 'Eggs', qty: '2' },
      { name: 'Soy sauce', qty: '1 tbsp' },
      { name: 'Spring onion', qty: '1 stalk' },
      { name: 'Oil', qty: '1 tbsp' },
      { name: 'Salt', qty: '1 pinch' },
    ],
    steps: [
      { text: 'Beat the eggs in a bowl with a pinch of salt.', ingredients: ['Eggs', 'Salt'], timerSec: null },
      { text: 'Heat the pan on high with 1 tbsp oil.', ingredients: ['Oil'], timerSec: 60 },
      { text: 'Add the rice and stir for 5 minutes.', ingredients: ['Cooked rice'], timerSec: 300 },
      { text: 'Add soy sauce and mix well.', ingredients: ['Soy sauce'], timerSec: null },
      { text: 'Push the rice to one side. Pour the eggs into the empty side.', ingredients: ['Eggs'], timerSec: null },
      { text: 'Let the eggs set for 30 seconds, then scramble them into the rice.', ingredients: ['Eggs'], timerSec: 30 },
      { text: 'Chop the spring onion and stir it through.', ingredients: ['Spring onion'], timerSec: null },
      { text: 'Taste, add salt if needed, and serve hot.', ingredients: ['Salt'], timerSec: null },
    ],
    svg: svg(
      plate +
        '<ellipse cx="60" cy="50" rx="32" ry="13" fill="#E2E2E2"/>' +
        '<circle cx="48" cy="48" r="4" fill="#FFFFFF"/><circle cx="66" cy="46" r="3.5" fill="#FFFFFF"/>' +
        `<circle cx="56" cy="54" r="3" fill="${ACCENT}"/><circle cx="72" cy="53" r="3" fill="${ACCENT}"/>` +
        '<rect x="40" y="52" width="6" height="2" fill="#666666"/><rect x="76" y="47" width="6" height="2" fill="#666666"/>',
    ),
  },
  {
    id: 'pancakes',
    name: 'Pancakes',
    minutes: 20,
    servings: 2,
    difficulty: 'Easy',
    tags: ['breakfast', 'sweet'],
    ingredients: [
      { name: 'Plain flour', qty: '150 g' },
      { name: 'Milk', qty: '200 ml' },
      { name: 'Egg', qty: '1' },
      { name: 'Sugar', qty: '1 tbsp' },
      { name: 'Baking powder', qty: '2 tsp' },
      { name: 'Butter', qty: '15 g' },
      { name: 'Maple syrup', qty: 'to serve' },
    ],
    steps: [
      { text: 'Mix the flour, sugar and baking powder in a large bowl.', ingredients: ['Plain flour', 'Sugar', 'Baking powder'], timerSec: null },
      { text: 'Whisk the egg and milk together, then pour into the dry mix.', ingredients: ['Egg', 'Milk'], timerSec: null },
      { text: 'Stir until just smooth. Rest the batter for 5 minutes.', ingredients: [], timerSec: 300 },
      { text: 'Melt a little butter in a pan over medium heat.', ingredients: ['Butter'], timerSec: null },
      { text: 'Pour in a ladle of batter. Cook until bubbles appear, about 2 minutes.', ingredients: [], timerSec: 120 },
      { text: 'Flip and cook the other side for 1 minute.', ingredients: [], timerSec: 60 },
      { text: 'Stack the pancakes and serve with maple syrup.', ingredients: ['Maple syrup'], timerSec: null },
    ],
    svg: svg(
      plate +
        '<ellipse cx="60" cy="54" rx="28" ry="8" fill="#E2E2E2" stroke="#A0A0A0"/>' +
        '<ellipse cx="60" cy="47" rx="28" ry="8" fill="#E2E2E2" stroke="#A0A0A0"/>' +
        '<ellipse cx="60" cy="40" rx="28" ry="8" fill="#E2E2E2" stroke="#A0A0A0"/>' +
        `<path d="M44 38 q16 -8 32 0 q-4 10 -8 4 q-6 8 -10 0 q-8 6 -14 -4 z" fill="${ACCENT}"/>` +
        '<rect x="54" y="30" width="12" height="6" rx="1.5" fill="#FFFFFF" stroke="#A0A0A0"/>',
    ),
  },
  {
    id: 'tomato-egg',
    name: 'Tomato & Egg',
    minutes: 10,
    servings: 2,
    difficulty: 'Easy',
    tags: ['quick', 'stir-fry', 'vegetarian'],
    ingredients: [
      { name: 'Tomatoes', qty: '2 medium' },
      { name: 'Eggs', qty: '3' },
      { name: 'Oil', qty: '2 tbsp' },
      { name: 'Sugar', qty: '1 tsp' },
      { name: 'Salt', qty: '1/2 tsp' },
      { name: 'Spring onion', qty: '1 stalk' },
    ],
    steps: [
      { text: 'Cut the tomatoes into wedges. Beat the eggs with a pinch of salt.', ingredients: ['Tomatoes', 'Eggs', 'Salt'], timerSec: null },
      { text: 'Heat 1 tbsp oil and scramble the eggs until just set. Move them to a plate.', ingredients: ['Oil', 'Eggs'], timerSec: 60 },
      { text: 'Add the rest of the oil and fry the tomatoes for 2 minutes until soft.', ingredients: ['Oil', 'Tomatoes'], timerSec: 120 },
      { text: 'Add the sugar and remaining salt. Stir until juicy.', ingredients: ['Sugar', 'Salt'], timerSec: null },
      { text: 'Return the eggs to the pan and fold gently for 30 seconds.', ingredients: ['Eggs'], timerSec: 30 },
      { text: 'Top with chopped spring onion and serve with rice.', ingredients: ['Spring onion'], timerSec: null },
    ],
    svg: svg(
      plate +
        `<path d="M38 52 q8 -14 18 -2 z" fill="${ACCENT}"/><path d="M62 56 q10 -14 20 -1 z" fill="${ACCENT}"/>` +
        `<path d="M54 44 q8 -12 16 0 z" fill="${ACCENT}"/>` +
        '<ellipse cx="48" cy="58" rx="9" ry="5" fill="#FFFFFF" stroke="#A0A0A0"/>' +
        '<ellipse cx="72" cy="46" rx="8" ry="4.5" fill="#FFFFFF" stroke="#A0A0A0"/>' +
        '<ellipse cx="60" cy="54" rx="6" ry="3.5" fill="#E2E2E2"/>',
    ),
  },
  {
    id: 'beef-stew',
    name: 'Beef Stew',
    minutes: 90,
    servings: 4,
    difficulty: 'Medium',
    tags: ['slow', 'beef', 'one-pot'],
    ingredients: [
      { name: 'Beef chuck', qty: '600 g' },
      { name: 'Carrots', qty: '2' },
      { name: 'Potatoes', qty: '3' },
      { name: 'Onion', qty: '1' },
      { name: 'Tomato paste', qty: '2 tbsp' },
      { name: 'Beef stock', qty: '800 ml' },
      { name: 'Plain flour', qty: '2 tbsp' },
      { name: 'Oil', qty: '2 tbsp' },
    ],
    steps: [
      { text: 'Cut the beef into 3 cm cubes and toss them in the flour.', ingredients: ['Beef chuck', 'Plain flour'], timerSec: null },
      { text: 'Brown the beef in oil over high heat, in batches, for about 5 minutes.', ingredients: ['Oil', 'Beef chuck'], timerSec: 300 },
      { text: 'Lower the heat. Add the chopped onion and cook for 3 minutes.', ingredients: ['Onion'], timerSec: 180 },
      { text: 'Stir in the tomato paste, then pour in the beef stock.', ingredients: ['Tomato paste', 'Beef stock'], timerSec: null },
      { text: 'Cover and simmer gently for 45 minutes.', ingredients: [], timerSec: 2700 },
      { text: 'Add the carrots and potatoes, cut into chunks.', ingredients: ['Carrots', 'Potatoes'], timerSec: null },
      { text: 'Simmer for another 25 minutes until the vegetables are tender.', ingredients: [], timerSec: 1500 },
      { text: 'Season to taste and serve.', ingredients: [], timerSec: null },
    ],
    svg: svg(
      bowl +
        '<ellipse cx="60" cy="44" rx="42" ry="8" fill="#666666"/>' +
        '<rect x="36" y="38" width="10" height="8" rx="2" fill="#333333"/><rect x="66" y="39" width="11" height="8" rx="2" fill="#333333"/>' +
        `<circle cx="54" cy="44" r="4" fill="${ACCENT}"/><circle cx="84" cy="43" r="3.5" fill="${ACCENT}"/>` +
        '<rect x="24" y="22" width="3" height="12" rx="1.5" fill="#A0A0A0"/><rect x="34" y="18" width="3" height="14" rx="1.5" fill="#A0A0A0"/>',
    ),
  },
  {
    id: 'cookies',
    name: 'Cookies',
    minutes: 35,
    servings: 12,
    difficulty: 'Easy',
    tags: ['baking', 'sweet'],
    ingredients: [
      { name: 'Butter', qty: '115 g, softened' },
      { name: 'Brown sugar', qty: '100 g' },
      { name: 'Egg', qty: '1' },
      { name: 'Vanilla extract', qty: '1 tsp' },
      { name: 'Plain flour', qty: '180 g' },
      { name: 'Baking soda', qty: '1/2 tsp' },
      { name: 'Chocolate chips', qty: '120 g' },
    ],
    steps: [
      { text: 'Preheat the oven to 180 °C and line a tray with baking paper.', ingredients: [], timerSec: null },
      { text: 'Beat the butter and brown sugar until pale, about 2 minutes.', ingredients: ['Butter', 'Brown sugar'], timerSec: 120 },
      { text: 'Beat in the egg and vanilla.', ingredients: ['Egg', 'Vanilla extract'], timerSec: null },
      { text: 'Fold in the flour and baking soda until no dry flour remains.', ingredients: ['Plain flour', 'Baking soda'], timerSec: null },
      { text: 'Stir in the chocolate chips.', ingredients: ['Chocolate chips'], timerSec: null },
      { text: 'Scoop 12 balls onto the tray, 5 cm apart.', ingredients: [], timerSec: null },
      { text: 'Bake for 12 minutes until the edges are golden.', ingredients: [], timerSec: 720 },
      { text: 'Cool on the tray for 5 minutes before moving them.', ingredients: [], timerSec: 300 },
    ],
    svg: svg(
      '<rect x="14" y="30" width="92" height="44" rx="4" fill="#FFFFFF" stroke="#A0A0A0" stroke-width="2"/>' +
        '<circle cx="36" cy="46" r="11" fill="#E2E2E2" stroke="#A0A0A0"/><circle cx="62" cy="58" r="11" fill="#E2E2E2" stroke="#A0A0A0"/>' +
        '<circle cx="86" cy="45" r="11" fill="#E2E2E2" stroke="#A0A0A0"/>' +
        '<circle cx="33" cy="44" r="2" fill="#333333"/><circle cx="39" cy="49" r="2" fill="#333333"/>' +
        '<circle cx="59" cy="56" r="2" fill="#333333"/><circle cx="66" cy="61" r="2" fill="#333333"/>' +
        '<circle cx="83" cy="43" r="2" fill="#333333"/><circle cx="89" cy="48" r="2" fill="#333333"/>' +
        `<rect x="14" y="30" width="92" height="5" rx="2" fill="${ACCENT}"/>`,
    ),
  },
  {
    id: 'corn-soup',
    name: 'Corn Soup',
    minutes: 25,
    servings: 3,
    difficulty: 'Easy',
    tags: ['soup'],
    ingredients: [
      { name: 'Sweetcorn', qty: '1 can (400 g)' },
      { name: 'Chicken stock', qty: '750 ml' },
      { name: 'Eggs', qty: '2' },
      { name: 'Cornstarch', qty: '2 tbsp' },
      { name: 'Water', qty: '3 tbsp' },
      { name: 'Salt', qty: '1/2 tsp' },
      { name: 'White pepper', qty: '1 pinch' },
    ],
    steps: [
      { text: 'Bring the chicken stock to a boil in a pot.', ingredients: ['Chicken stock'], timerSec: null },
      { text: 'Add the sweetcorn and simmer for 10 minutes.', ingredients: ['Sweetcorn'], timerSec: 600 },
      { text: 'Mix the cornstarch with the water to make a smooth slurry.', ingredients: ['Cornstarch', 'Water'], timerSec: null },
      { text: 'Stir the slurry into the soup and cook for 2 minutes until it thickens.', ingredients: [], timerSec: 120 },
      { text: 'Beat the eggs. Pour them in slowly while stirring to make egg ribbons.', ingredients: ['Eggs'], timerSec: null },
      { text: 'Season with salt and white pepper, then serve.', ingredients: ['Salt', 'White pepper'], timerSec: null },
    ],
    svg: svg(
      bowl +
        '<ellipse cx="60" cy="44" rx="42" ry="8" fill="#E2E2E2"/>' +
        `<circle cx="44" cy="43" r="2.5" fill="${ACCENT}"/><circle cx="58" cy="46" r="2.5" fill="${ACCENT}"/>` +
        `<circle cx="72" cy="42" r="2.5" fill="${ACCENT}"/><circle cx="84" cy="45" r="2.5" fill="${ACCENT}"/>` +
        '<path d="M34 46 q10 -4 18 0 M64 47 q8 -4 14 0" stroke="#FFFFFF" stroke-width="2.5" fill="none"/>',
    ),
  },
  {
    id: 'curry',
    name: 'Curry',
    minutes: 40,
    servings: 4,
    difficulty: 'Medium',
    tags: ['chicken', 'one-pot'],
    ingredients: [
      { name: 'Chicken thigh', qty: '500 g' },
      { name: 'Onion', qty: '1' },
      { name: 'Potatoes', qty: '2' },
      { name: 'Carrot', qty: '1' },
      { name: 'Curry roux', qty: '100 g' },
      { name: 'Water', qty: '700 ml' },
      { name: 'Oil', qty: '1 tbsp' },
    ],
    steps: [
      { text: 'Cut the chicken, onion, potatoes and carrot into bite-size pieces.', ingredients: ['Chicken thigh', 'Onion', 'Potatoes', 'Carrot'], timerSec: null },
      { text: 'Heat the oil and fry the onion for 3 minutes until soft.', ingredients: ['Oil', 'Onion'], timerSec: 180 },
      { text: 'Add the chicken and cook until no longer pink, about 4 minutes.', ingredients: ['Chicken thigh'], timerSec: 240 },
      { text: 'Add the potatoes, carrot and water. Bring to a boil.', ingredients: ['Potatoes', 'Carrot', 'Water'], timerSec: null },
      { text: 'Cover and simmer for 15 minutes until the potatoes are tender.', ingredients: [], timerSec: 900 },
      { text: 'Turn off the heat. Break in the curry roux and stir until it melts.', ingredients: ['Curry roux'], timerSec: null },
      { text: 'Simmer on low for 5 more minutes, stirring often. Serve with rice.', ingredients: [], timerSec: 300 },
    ],
    svg: svg(
      plate +
        '<ellipse cx="46" cy="52" rx="20" ry="11" fill="#FFFFFF" stroke="#A0A0A0"/>' +
        `<path d="M58 44 q20 -6 30 6 q-6 12 -28 10 z" fill="${ACCENT}"/>` +
        '<rect x="66" y="47" width="7" height="6" rx="1.5" fill="#FFFFFF" opacity="0.85"/>' +
        '<rect x="76" y="50" width="6" height="5" rx="1.5" fill="#E2E2E2"/>',
    ),
  },
  {
    id: 'salad',
    name: 'Salad',
    minutes: 10,
    servings: 2,
    difficulty: 'Easy',
    tags: ['quick', 'vegetarian', 'no-cook'],
    ingredients: [
      { name: 'Lettuce', qty: '1 head' },
      { name: 'Cherry tomatoes', qty: '10' },
      { name: 'Cucumber', qty: '1/2' },
      { name: 'Olive oil', qty: '2 tbsp' },
      { name: 'Lemon juice', qty: '1 tbsp' },
      { name: 'Honey', qty: '1 tsp' },
      { name: 'Salt', qty: '1 pinch' },
    ],
    steps: [
      { text: 'Wash the lettuce and spin or pat it dry.', ingredients: ['Lettuce'], timerSec: null },
      { text: 'Tear the lettuce into bite-size pieces.', ingredients: ['Lettuce'], timerSec: null },
      { text: 'Halve the cherry tomatoes and slice the cucumber.', ingredients: ['Cherry tomatoes', 'Cucumber'], timerSec: null },
      { text: 'Whisk the olive oil, lemon juice, honey and salt into a dressing.', ingredients: ['Olive oil', 'Lemon juice', 'Honey', 'Salt'], timerSec: null },
      { text: 'Chill the vegetables for 2 minutes while the dressing settles.', ingredients: [], timerSec: 120 },
      { text: 'Toss everything with the dressing just before serving.', ingredients: [], timerSec: null },
    ],
    svg: svg(
      bowl +
        '<path d="M26 44 q8 -16 18 -4 q6 -14 16 -2 q8 -14 18 0 q8 -12 16 6 z" fill="#A0A0A0"/>' +
        `<circle cx="44" cy="40" r="4.5" fill="${ACCENT}"/><circle cx="70" cy="38" r="4.5" fill="${ACCENT}"/>` +
        '<circle cx="58" cy="42" r="5" fill="#FFFFFF" stroke="#666666"/><circle cx="82" cy="42" r="4" fill="#FFFFFF" stroke="#666666"/>',
    ),
  },
];

const BY_ID = new Map(RECIPES.map((r) => [r.id, r]));

/** Recipe by id, or null. */
export function getRecipe(id) {
  return BY_ID.get(id) ?? null;
}

// Normalise free text (typed or speech transcript) so that
// "Tomato and Egg", "tomato & egg", "tomato-egg" all compare equal.
export function normaliseText(s) {
  return String(s ?? '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    // drop filler words common in spoken queries ("search for the fried rice recipe please")
    .replace(/\b(the|a|an|recipe|recipes|please|search|find|show|me|for|open|i|want|to|cook|make|some)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Simple plural tolerance: "eggs" ~ "egg", "tomatoes" ~ "tomato".
const stem = (w) => w.replace(/(es|s)$/, '');

function haystack(r) {
  return [r.name, r.id, ...r.tags, ...r.ingredients.map((i) => i.name)].map(normaliseText).join(' | ');
}
const HAY = new Map(RECIPES.map((r) => [r.id, haystack(r)]));

/**
 * Case-insensitive search over name, ingredients and tags.
 * Every query word must appear (stem-tolerant) somewhere in the recipe.
 * Empty query returns all recipes. Returns recipe objects in library order.
 */
export function searchRecipes(query, list = RECIPES) {
  const q = normaliseText(query);
  if (!q) return list.slice();
  const words = q.split(' ').filter((w) => w && w !== 'and');
  if (!words.length) return list.slice();
  return list.filter((r) => {
    const hay = HAY.get(r.id) ?? haystack(r);
    const hayWords = hay.split(/[ |]+/).map(stem);
    return words.every((w) => {
      const sw = stem(w);
      return hay.includes(w) || hayWords.some((h) => h === sw || (sw.length >= 3 && h.startsWith(sw)));
    });
  });
}
