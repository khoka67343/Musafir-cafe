// ─────────────────────────────────────────────────────────────────────────────
// MUsafir CAfe — Digital Menu Book data (single source of truth)
//
// Edit names, descriptions, prices and availability here; the book re-renders.
// PRICES ARE DEMO VALUES. Replace them with the café's real prices before launch.
//
// Item shape (fields marked "future" are reserved for later phases and unused now):
//   id            stable string id — a future cart/QR order will reference this
//   name          display name
//   description   one short line
//   price         number in the currency set in src/config/ordering.js
//   status        'available' | 'new' | 'limited' | 'sold-out'   (optional)
//   tags          ['vegetarian' | 'spicy' | 'signature']          (optional)
//   photo         Unsplash photo id (real photography, Unsplash License) — see docs/IMAGE_CREDITS.md
//   alt           image description for screen readers
//   customization optional: template name from customizations.js (default comes from the section), or null
//   defaults      optional: preselected options, e.g. { sauce: 'spicy' }
// ─────────────────────────────────────────────────────────────────────────────

export const bookSettings = {
  title: 'Our Signature Menu',
  pricesAreDemo: true, // shows a small "demo prices" note on the welcome and info pages
};

export const statusLabels = {
  new: 'New',
  limited: 'Limited',
  'sold-out': 'Sold out today',
};

// Each section fills one two-page spread: `left` and `right` hold up to 3 items each.
export const menuSections = [
  {
    id: 'pizza',
    title: 'Pizza Collection',
    intro: 'Stretched by hand, baked in the wood-fired oven at 450°C.',
    left: [
      {
        id: 'pz-margherita', name: 'Margherita', price: 449, tags: ['vegetarian', 'signature'],
        description: 'Tomato, fior di latte, fresh basil, olive oil.',
        photo: '1574071318508-1cdbab80d002', alt: 'Margherita pizza with basil leaves',
      },
      {
        id: 'pz-pepperoni', name: 'Classic Pepperoni', price: 549, tags: ['spicy'],
        description: 'Cup pepperoni, mozzarella, oregano, chilli oil.',
        photo: '1628840042765-356cda07504e', alt: 'Whole pepperoni pizza seen from above',
      },
      {
        id: 'pz-garden', name: 'Garden Green', price: 499, tags: ['vegetarian'],
        description: 'Spinach, rocket, fior di latte, garlic oil.',
        photo: '1593560708920-61dd98c46a4e', alt: 'Pizza topped with spinach and fresh cheese',
      },
    ],
    right: [
      {
        id: 'pz-bbq-chicken', name: 'BBQ Chicken', price: 599, status: 'new',
        description: 'Smoky barbecue sauce, roast chicken, red onion.',
        photo: '1571407970349-bc81e7e96d47', alt: 'Barbecue chicken pizza on a wooden board',
      },
      {
        id: 'pz-musafir-special', name: 'Musafir Special', price: 649, tags: ['signature'],
        description: 'The chef’s pick of the day’s best toppings.',
        photo: '1595708684082-a173bb3a06c5', alt: 'A slice being lifted from a loaded pizza',
      },
      {
        id: 'pz-four-cheese', name: 'Four Cheese Pull', price: 579, tags: ['vegetarian'], status: 'limited',
        description: 'Mozzarella, cheddar, parmesan and smoked cheese.',
        photo: '1588315029754-2dd089d39a1a', alt: 'Cheese stretching from a pizza slice',
      },
    ],
  },
  {
    id: 'burgers',
    title: 'Burger Collection',
    intro: 'Toasted brioche buns, hand-pressed patties, house sauces.',
    left: [
      {
        id: 'bg-classic', name: 'Classic Cheeseburger', price: 349,
        description: 'Beef patty, cheddar, pickles, onion, house sauce.',
        photo: '1568901346375-23c9450c58cd', alt: 'Double cheeseburger on a dark background',
      },
      {
        id: 'bg-smoky-stack', name: 'Smoky Stack', price: 429,
        description: 'Two patties, smoked cheese, crispy onions.',
        photo: '1553979459-d2229ba7433b', alt: 'Tall stacked burger with melted cheese',
      },
      {
        id: 'bg-garden', name: 'Garden Burger', price: 299, tags: ['vegetarian'],
        description: 'Spiced veg patty, lettuce, tomato, mint mayo.',
        photo: '1571091718767-18b5b1457add', alt: 'Burger with lettuce and tomato',
      },
    ],
    right: [
      {
        id: 'bg-double-cheese', name: 'Double Cheese Melt', price: 449,
        description: 'Double beef, double cheddar, caramelised onion.',
        photo: '1572802419224-296b0aeee0d9', alt: 'Burger with two layers of melted cheese',
      },
      {
        id: 'bg-smash', name: 'Street Smash', price: 399, tags: ['spicy'], status: 'new',
        description: 'Crisp-edged smash patty, jalapeños, chipotle mayo.',
        photo: '1607013251379-e6eecfffe234', alt: 'Smash burger with crispy patty edges',
      },
      {
        id: 'bg-combo', name: 'Burger & Fries', price: 449,
        description: 'Classic cheeseburger with a basket of fries.',
        photo: '1551782450-a2132b4ba21d', alt: 'Burger served with fries',
      },
    ],
  },
  {
    id: 'pasta',
    title: 'Pasta & Noodles',
    intro: 'Italian classics and noodle bowls from further down the road.',
    left: [
      {
        id: 'pa-arrabbiata', name: 'Penne Arrabbiata', price: 379, tags: ['vegetarian', 'spicy'], defaults: { sauce: 'spicy' },
        description: 'Tomato, garlic, red chilli, parsley.',
        photo: '1621996346565-e3dbc646d9a9', alt: 'Penne in a red chilli tomato sauce',
      },
      {
        id: 'pa-alfredo', name: 'Fettuccine Alfredo', price: 419, tags: ['vegetarian'], defaults: { sauce: 'white' },
        description: 'Butter, cream and parmesan, black pepper.',
        photo: '1645112411341-6c4fd023714a', alt: 'Creamy fettuccine alfredo in a bowl',
      },
      {
        id: 'pa-prawn', name: 'Garlic Prawn Pasta', price: 529,
        description: 'Prawns, cherry tomatoes, garlic, white wine sauce.',
        photo: '1563379926898-05f4575a45d8', alt: 'Pasta with prawns in a pan',
      },
    ],
    right: [
      {
        id: 'pa-rosa', name: 'Penne Rosa', price: 399, tags: ['vegetarian'], defaults: { sauce: 'red' },
        description: 'Tomato cream sauce, basil, parmesan.',
        photo: '1555949258-eb67b1ef0ceb', alt: 'Penne in a pink tomato cream sauce',
      },
      {
        id: 'nd-ramen', name: 'Musafir Ramen', price: 449, status: 'limited', customization: 'noodles',
        description: 'Rich broth, noodles, soft egg, spring onion.',
        photo: '1569718212165-3a8278d5f624', alt: 'Bowl of ramen with soft-boiled eggs',
      },
      {
        id: 'nd-chow-mein', name: 'Street Chow Mein', price: 329, tags: ['spicy'], customization: 'noodles', defaults: { spice: 'hot' },
        description: 'Wok-tossed noodles, vegetables, soy and chilli.',
        photo: '1585032226651-759b368d7246', alt: 'Stir-fried noodles with chopsticks',
      },
    ],
  },
  {
    id: 'chicken',
    title: 'Chicken & Sides',
    intro: 'Crisp, grilled or roasted — and the sides to share.',
    left: [
      {
        id: 'ck-fried', name: 'Crispy Fried Chicken', price: 399,
        description: 'Buttermilk-brined, double-fried, honey dip.',
        photo: '1626082927389-6cd097cdc6ec', alt: 'Golden fried chicken pieces on a rack',
      },
      {
        id: 'ck-wings', name: 'Hot Wings', price: 349, tags: ['spicy'],
        description: 'Six wings tossed in house hot sauce.',
        photo: '1608039755401-742074f0548d', alt: 'Glazed chicken wings in a basket',
      },
      {
        id: 'ck-grilled', name: 'Herb Grilled Chicken', price: 449,
        description: 'Lemon-herb chicken breast, grilled vegetables.',
        photo: '1532550907401-a500c9a57435', alt: 'Grilled chicken breast with lemon',
      },
    ],
    right: [
      {
        id: 'ck-roast', name: 'Roast Half Chicken', price: 549, status: 'sold-out',
        description: 'Slow-roasted with garlic and thyme.',
        photo: '1598103442097-8b74394b95c6', alt: 'Roast chicken in a cast-iron pan',
      },
      {
        id: 'sd-fries', name: 'Basket of Fries', price: 179, tags: ['vegetarian'],
        description: 'Skin-on fries, sea salt, house ketchup.',
        photo: '1630384060421-cb20d0e0649d', alt: 'Fries in a wire basket',
      },
      {
        id: 'sd-onion-rings', name: 'Onion Rings', price: 199, tags: ['vegetarian'],
        description: 'Beer-battered rings, smoky dip.',
        photo: '1639024471283-03518883512d', alt: 'Crispy battered onion rings',
      },
    ],
  },
  {
    id: 'drinks',
    title: 'Drinks & Desserts',
    intro: 'Cold glasses and something sweet to end the journey.',
    leftHeading: 'Drinks',
    rightHeading: 'Desserts',
    left: [
      {
        id: 'dr-iced-coffee', name: 'Iced Caramel Coffee', price: 229,
        description: 'Double espresso, milk, caramel, ice.',
        photo: '1461023058943-07fcbe16d735', alt: 'Iced coffee in a tall glass',
      },
      {
        id: 'dr-lemonade', name: 'Strawberry Lemonade', price: 199, tags: ['vegetarian'],
        description: 'Fresh lemon, strawberry, mint, soda.',
        photo: '1497534446932-c925b458314e', alt: 'Glasses of pink strawberry lemonade',
      },
      {
        id: 'dr-shake', name: 'Cookies & Cream Shake', price: 249, tags: ['vegetarian'], status: 'new',
        description: 'Vanilla ice cream, cookie crumble, cream.',
        photo: '1572490122747-3968b75cc699', alt: 'Thick milkshake topped with cookies',
      },
    ],
    right: [
      {
        id: 'ds-chocolate-cake', name: 'Chocolate Fudge Cake', price: 279, tags: ['vegetarian'],
        description: 'Layered chocolate sponge, ganache.',
        photo: '1578985545062-69928b1d9587', alt: 'Chocolate cake with ganache drips',
      },
      {
        id: 'ds-brownie', name: 'Warm Brownie', price: 219, tags: ['vegetarian'],
        description: 'Served warm with vanilla ice cream.',
        photo: '1606313564200-e75d5e30476c', alt: 'Stack of fudgy brownies',
      },
      {
        id: 'ds-cookie-jar', name: 'Cookie Crumble Jar', price: 239, tags: ['vegetarian'],
        description: 'Chocolate mousse, cookie layers, cream.',
        photo: '1563805042-7684c019e1cb', alt: 'Layered chocolate dessert in a jar',
      },
    ],
  },
];

// Photo for the welcome page (real photography of the dining room).
export const welcomePhoto = { photo: '1517248135467-4c7edcad34c4', alt: 'The dining room in the evening' };

// Page layout of the book. Page-flip pairs pages as [0] [1|2] [3|4] … [last],
// so every section's left page sits on an odd index and faces its right page.
export function buildBookPages() {
  const pages = [
    { kind: 'cover' },
    { kind: 'contents' },
    { kind: 'welcome', number: 1 },
  ];
  menuSections.forEach((section, i) => {
    const n = 2 + i * 2;
    pages.push({ kind: 'food', side: 'left', section, items: section.left, number: n });
    pages.push({ kind: 'food', side: 'right', section, items: section.right, number: n + 1 });
  });
  const last = 2 + menuSections.length * 2;
  pages.push({ kind: 'thanks', number: last });
  pages.push({ kind: 'info', number: last + 1 });
  pages.push({ kind: 'back' });
  return pages;
}

// Map a section id to the book page index where its spread starts.
export function sectionPageIndex(sectionId) {
  const i = menuSections.findIndex((s) => s.id === sectionId);
  return i < 0 ? 0 : 3 + i * 2;
}
