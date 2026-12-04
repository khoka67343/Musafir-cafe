// Structured for Phase 2: stable ids, numeric prices, categories and tags
// so a cart can reference items directly. Prices are placeholders.
export const categories = [
  { id: 'pizza', label: 'Wood-fired pizza' },
  { id: 'plates', label: 'Plates' },
  { id: 'coffee', label: 'Coffee & sweet' },
];

export const menu = [
  {
    id: 'margherita-musafir',
    category: 'pizza',
    name: 'Margherita Musafir',
    description: 'San Marzano tomato, fior di latte, basil, a long 72-hour dough.',
    price: 549,
    tags: ['vegetarian', 'signature'],
    photo: '1574071318508-1cdbab80d002',
  },
  {
    id: 'smoked-pepperoni',
    category: 'pizza',
    name: 'Smoked Pepperoni & Honey',
    description: 'Cup pepperoni, chilli honey, smoked mozzarella, oregano.',
    price: 699,
    tags: ['spicy'],
    photo: '1534308983496-4fabb1a015ee',
  },
  {
    id: 'garden-flatbread',
    category: 'pizza',
    name: 'Garden Route',
    description: 'Wilted spinach, rocket, fior di latte, garlic oil and aged parmesan.',
    price: 599,
    tags: ['vegetarian'],
    photo: '1593560708920-61dd98c46a4e',
  },
  {
    id: 'ember-steak',
    category: 'plates',
    name: 'Ember Steak',
    description: 'Fire-seared tenderloin, rosemary butter, hand-cut fries.',
    price: 1149,
    tags: [],
    photo: '1600891964092-4316c288032e',
  },
  {
    id: 'caravan-bowl',
    category: 'plates',
    name: 'Caravan Bowl',
    description: 'Grains, roasted vegetables, herbs, lemon-tahini dressing.',
    price: 479,
    tags: ['vegetarian'],
    photo: '1540189549336-e6e99c3679fe',
  },
  {
    id: 'slow-pour',
    category: 'coffee',
    name: 'The Slow Pour',
    description: 'Single-origin filter, brewed to order. Ask what is on the bar today.',
    price: 249,
    tags: ['vegetarian'],
    photo: '1442512595331-e89e73853f31',
  },
];

// The three dishes shown as "stops" on the homepage route.
export const signatureIds = ['margherita-musafir', 'ember-steak', 'slow-pour'];
