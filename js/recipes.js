// Preset recipe library for the Touchless Kitchen Interface prototype.
// Names, order and total times follow the Design A wireframe
// (05_Project_Design_Report/figures/draw_wireframes_v2.py, screen_A1).
// Pure data + pure helpers: no DOM, safe to import under Node.

const ACCENT = '#D9480F';

// ------------------------------------------------------------------ difficulty (Round 2)
// Three non-empty levels (3 / 3 / 2). Colour-blind safe: every badge carries
// dots + a text label, colour is only a third, redundant cue.
// `recipe.difficulty` stays the English display label ('Easy' …) that the
// existing views print; `recipe.difficultyId` is the filter / grouping key.
export const DIFFICULTIES = Object.freeze([
  Object.freeze({ id: 'easy', rank: 0, label: 'Easy', labelZh: '簡單', dots: '●○○', filled: 1, bg: '#DCEBE5', fg: '#1F5244' }),
  Object.freeze({ id: 'medium', rank: 1, label: 'Medium', labelZh: '中等', dots: '●●○', filled: 2, bg: '#F6E9D2', fg: '#7A4B12' }),
  Object.freeze({ id: 'hard', rank: 2, label: 'Hard', labelZh: '困難', dots: '●●●', filled: 3, bg: '#F7E2D6', fg: '#9E3410' }),
]);
const DIFF_BY_KEY = new Map(DIFFICULTIES.flatMap((d) => [[d.id, d], [d.label.toLowerCase(), d], [d.labelZh, d]]));

/** Difficulty metadata for an id ('easy'), label ('Easy' / '簡單') or recipe object; null if unknown. */
export function difficultyMeta(d) {
  const key = d && typeof d === 'object' ? d.difficultyId ?? d.difficulty : d;
  return DIFF_BY_KEY.get(String(key ?? '').trim().toLowerCase()) ?? DIFF_BY_KEY.get(String(key ?? '').trim()) ?? null;
}

/** 0 easy, 1 medium, 2 hard; -1 when unknown. Accepts the same inputs as difficultyMeta. */
export function difficultyRank(d) {
  return difficultyMeta(d)?.rank ?? -1;
}

/**
 * Group recipes by difficulty, easy → hard. Always returns the three groups
 * (a group may be empty for a filtered list); recipe order inside a group is
 * the order of `list`. Each group: { id, difficulty: meta, recipes, minMinutes, maxMinutes }.
 */
export function groupByDifficulty(list = RECIPES) {
  return DIFFICULTIES.map((meta) => {
    const recipes = list.filter((r) => difficultyMeta(r)?.id === meta.id);
    const mins = recipes.map((r) => r.minutes);
    return {
      id: meta.id,
      difficulty: meta,
      recipes,
      minMinutes: mins.length ? Math.min(...mins) : null,
      maxMinutes: mins.length ? Math.max(...mins) : null,
    };
  });
}

// Dish art: each recipe has `photo` (relative path to a 960x600 JPEG in
// assets/dishes/, named after the recipe id) and `svg` (inline flat drawing).
// The view shows the photo and swaps in the SVG if the photo fails to load.
// This module stays DOM-free: both are plain strings.
//
// Shared SVG wrapper, viewBox 0 0 120 90. The backdrop is transparent unless
// the page defines `--art-bg` (e.g. warm #EFE6D8), so no cold grey box shows
// on warm cards. (CSS variables work in the inline `style`, not in `fill=`.)
const svg = (body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 90" role="img" aria-hidden="true">` +
  `<rect width="120" height="90" rx="8" style="fill:var(--art-bg, transparent)"/>${body}</svg>`;

// A plate seen from above-ish, used by several dishes.
const plate = '<ellipse cx="60" cy="56" rx="44" ry="20" fill="#FFFFFF" stroke="#A0A0A0" stroke-width="2"/>';
const bowl =
  '<path d="M18 44 h84 a42 34 0 0 1 -84 0 z" fill="#FFFFFF" stroke="#A0A0A0" stroke-width="2"/>' +
  '<rect x="44" y="76" width="32" height="5" rx="2.5" fill="#A0A0A0"/>';

export const RECIPES = [
  {
    id: 'fried-rice',
    photo: 'assets/dishes/fried-rice.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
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
    photo: 'assets/dishes/pancakes.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
    name: 'Pancakes',
    minutes: 20,
    servings: 2,
    difficulty: 'Medium',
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
    photo: 'assets/dishes/tomato-egg.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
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
    photo: 'assets/dishes/beef-stew.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
    name: 'Beef Stew',
    minutes: 90,
    servings: 4,
    difficulty: 'Hard', // browning in batches + two-stage slow simmer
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
    photo: 'assets/dishes/cookies.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
    name: 'Cookies',
    minutes: 35,
    servings: 12,
    difficulty: 'Hard', // precise oven temperature + creaming + timed bake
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
    photo: 'assets/dishes/corn-soup.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
    name: 'Corn Soup',
    minutes: 25,
    servings: 3,
    difficulty: 'Medium',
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
    photo: 'assets/dishes/curry.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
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
    photo: 'assets/dishes/salad.jpg', // real dish photo (960x600 JPEG); svg below is the fallback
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

// ------------------------------------------------------------------ Traditional Chinese (written HK usage)
// Merged onto RECIPES below as nameZh / difficultyZh / tagsZh, ingredient
// nameZh + qtyZh and step textZh. The English fields stay the canonical ids
// for voice matching ("open fried rice"), step.ingredients links and timer labels.
const TAG_ZH = {
  quick: '快速', rice: '飯類', 'stir-fry': '炒', breakfast: '早餐', sweet: '甜點', vegetarian: '素食',
  slow: '慢煮', beef: '牛肉', 'one-pot': '一鍋煮', baking: '烘焙', soup: '湯', chicken: '雞肉', 'no-cook': '免煮',
};
const DIFFICULTY_ZH = Object.fromEntries(DIFFICULTIES.map((d) => [d.label, d.labelZh])); // 簡單 / 中等 / 困難

// [name, [ [ingredient, qty], … ] in the same order as English, [step text, …] ]
const ZH = {
  'fried-rice': ['蛋炒飯',
    [['熟飯', '2 碗'], ['雞蛋', '2 隻'], ['豉油', '1 湯匙'], ['葱', '1 條'], ['油', '1 湯匙'], ['鹽', '少許']],
    ['在碗中把雞蛋加少許鹽打勻。',
      '大火燒熱鑊，加入 1 湯匙油。',
      '加入米飯，翻炒 5 分鐘。',
      '加入豉油拌勻。',
      '把飯推到一邊，將蛋液倒入空出的一邊。',
      '待蛋液凝固 30 秒，再炒散拌入飯中。',
      '把葱切碎，拌入飯中。',
      '試味，按需要加鹽，趁熱上碟。']],
  pancakes: ['班戟',
    [['普通麵粉', '150 克'], ['牛奶', '200 毫升'], ['雞蛋', '1 隻'], ['砂糖', '1 湯匙'], ['泡打粉', '2 茶匙'], ['牛油', '15 克'], ['楓糖漿', '伴食適量']],
    ['在大碗中混合麵粉、砂糖和泡打粉。',
      '把雞蛋和牛奶拂勻，倒入乾粉中。',
      '攪拌至剛好順滑，讓麵糊靜置 5 分鐘。',
      '以中火在平底鑊中溶化少許牛油。',
      '倒入一勺麵糊，煎至表面起泡，約 2 分鐘。',
      '翻面再煎 1 分鐘。',
      '把班戟疊好，淋上楓糖漿享用。']],
  'tomato-egg': ['番茄炒蛋',
    [['番茄', '2 個（中型）'], ['雞蛋', '3 隻'], ['油', '2 湯匙'], ['砂糖', '1 茶匙'], ['鹽', '1/2 茶匙'], ['葱', '1 條']],
    ['番茄切角，雞蛋加少許鹽打勻。',
      '燒熱 1 湯匙油，把蛋炒至剛凝固，盛起備用。',
      '加入餘下的油，把番茄炒 2 分鐘至軟身。',
      '加入砂糖和餘下的鹽，炒至出汁。',
      '把炒蛋回鑊，輕手翻拌 30 秒。',
      '撒上葱花，伴飯享用。']],
  'beef-stew': ['燉牛肉',
    [['牛肩肉', '600 克'], ['紅蘿蔔', '2 條'], ['薯仔', '3 個'], ['洋葱', '1 個'], ['番茄膏', '2 湯匙'], ['牛肉清湯', '800 毫升'], ['普通麵粉', '2 湯匙'], ['油', '2 湯匙']],
    ['把牛肉切成 3 厘米方塊，均勻沾上麵粉。',
      '以大火用油分批把牛肉煎至上色，約 5 分鐘。',
      '調低火力，加入洋葱碎炒 3 分鐘。',
      '拌入番茄膏，再倒入牛肉清湯。',
      '蓋上鍋蓋，以小火燉 45 分鐘。',
      '加入切塊的紅蘿蔔和薯仔。',
      '再燉 25 分鐘，至蔬菜熟軟。',
      '按口味調味，即可上碟。']],
  cookies: ['曲奇',
    [['牛油', '115 克（已軟化）'], ['黃糖', '100 克'], ['雞蛋', '1 隻'], ['雲呢拿香油', '1 茶匙'], ['普通麵粉', '180 克'], ['梳打粉', '1/2 茶匙'], ['朱古力粒', '120 克']],
    ['把焗爐預熱至 180 °C，在焗盤鋪上烘焙紙。',
      '把牛油和黃糖打至顏色變淺，約 2 分鐘。',
      '加入雞蛋和雲呢拿香油拌勻。',
      '拌入麵粉和梳打粉，至看不見乾粉。',
      '拌入朱古力粒。',
      '把麵團分成 12 球放在焗盤上，每球相隔 5 厘米。',
      '焗 12 分鐘，至邊緣呈金黃色。',
      '留在焗盤上放涼 5 分鐘，然後才移走。']],
  'corn-soup': ['粟米湯',
    [['粟米粒', '1 罐（400 克）'], ['雞湯', '750 毫升'], ['雞蛋', '2 隻'], ['粟粉', '2 湯匙'], ['清水', '3 湯匙'], ['鹽', '1/2 茶匙'], ['白胡椒粉', '少許']],
    ['在鍋中把雞湯煮滾。',
      '加入粟米粒，以小火煮 10 分鐘。',
      '把粟粉與清水調成順滑的粉漿。',
      '把粉漿拌入湯中，煮 2 分鐘至湯變稠。',
      '雞蛋打勻，一邊攪拌一邊慢慢倒入，形成蛋花。',
      '以鹽和白胡椒粉調味，即可享用。']],
  curry: ['咖哩雞',
    [['雞髀肉', '500 克'], ['洋葱', '1 個'], ['薯仔', '2 個'], ['紅蘿蔔', '1 條'], ['咖哩磚', '100 克'], ['清水', '700 毫升'], ['油', '1 湯匙']],
    ['把雞肉、洋葱、薯仔和紅蘿蔔切成一口大小。',
      '燒熱油，把洋葱炒 3 分鐘至軟身。',
      '加入雞肉，炒至不再呈粉紅色，約 4 分鐘。',
      '加入薯仔、紅蘿蔔和清水，煮至沸騰。',
      '蓋上鍋蓋，以小火煮 15 分鐘，至薯仔熟軟。',
      '關火，放入咖哩磚，攪拌至完全溶化。',
      '再以小火煮 5 分鐘，期間不時攪拌。伴飯享用。']],
  salad: ['沙律',
    [['生菜', '1 棵'], ['車厘茄', '10 粒'], ['青瓜', '半條'], ['橄欖油', '2 湯匙'], ['檸檬汁', '1 湯匙'], ['蜜糖', '1 茶匙'], ['鹽', '少許']],
    ['洗淨生菜，用蔬菜脫水器甩乾或用廚房紙吸乾。',
      '把生菜撕成一口大小。',
      '車厘茄切半，青瓜切片。',
      '把橄欖油、檸檬汁、蜜糖和鹽拂勻成沙律醬。',
      '把蔬菜冷藏 2 分鐘，讓沙律醬稍為靜置。',
      '上桌前才把所有材料與沙律醬拌勻。']],
};

for (const r of RECIPES) {
  const [nameZh, ings, steps] = ZH[r.id];
  r.nameZh = nameZh;
  r.difficultyId = difficultyMeta(r.difficulty).id;
  r.difficultyZh = DIFFICULTY_ZH[r.difficulty] ?? r.difficulty;
  r.tagsZh = r.tags.map((t) => TAG_ZH[t] ?? t);
  r.ingredients.forEach((ing, i) => { ing.nameZh = ings[i][0]; ing.qtyZh = ings[i][1]; });
  r.steps.forEach((s, i) => { s.textZh = steps[i]; });
}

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
  // Typed Chinese ("蛋", "番茄 雞蛋"): every CJK chunk must appear in the Chinese name/ingredients/tags.
  const cjk = String(query ?? '').match(/[㐀-鿿豈-﫿]+/g);
  if (cjk) {
    return list.filter((r) => {
      const hay = [r.nameZh, ...(r.tagsZh ?? []), ...r.ingredients.map((i) => i.nameZh)].join('|');
      return cjk.every((w) => hay.includes(w));
    });
  }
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
