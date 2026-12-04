// ─────────────────────────────────────────────────────────────────────────────
// Customisation templates (DEMO configurations — edit names and prices freely).
//
// CustomizationGroup:
//   id                 stable id (stored in carts — avoid renaming once live)
//   name               label shown to customers
//   type               'single' (choose one) | 'multiple' (choose any)
//   required           a choice must be made before adding to the cart
//   multipleSelection  true for 'multiple' groups (kept for clarity / future APIs)
//   max                optional limit for multiple groups
//   options            CustomizationOption[]
//
// CustomizationOption:
//   id, name, price (added to the base price; 0 = included), selectedByDefault
//
// Products pick a template by category in src/data/products.js, and an item in
// menuBook.js can override with `customization: 'templateName'` or `customization: null`.
// ─────────────────────────────────────────────────────────────────────────────

const single = (id, name, required, options) => ({ id, name, type: 'single', required, multipleSelection: false, options });
const multiple = (id, name, options, max) => ({ id, name, type: 'multiple', required: false, multipleSelection: true, max, options });
const opt = (id, name, price = 0, selectedByDefault = false) => ({ id, name, price, selectedByDefault });

export const customizationTemplates = {
  pizza: [
    single('size', 'Size', true, [
      opt('regular', 'Regular (8")', 0, true),
      opt('medium', 'Medium (10")', 150),
      opt('large', 'Large (12")', 300),
    ]),
    // No default on purpose: the customer must pick a crust.
    single('crust', 'Crust', true, [
      opt('classic', 'Classic hand-stretched', 0),
      opt('cheese-burst', 'Cheese Burst', 120),
      opt('thin', 'Thin Crust', 0),
    ]),
    single('sauce', 'Sauce', true, [
      opt('tomato', 'Classic Tomato', 0, true),
      opt('bbq', 'BBQ', 30),
      opt('spicy', 'Spicy', 20),
    ]),
    multiple('toppings', 'Extra toppings', [
      opt('extra-cheese', 'Extra Cheese', 60),
      opt('mushroom', 'Mushroom', 40),
      opt('olives', 'Olives', 40),
      opt('chicken', 'Chicken', 80),
      opt('pepperoni', 'Pepperoni', 90),
    ]),
  ],

  burger: [
    single('patty', 'Patty', true, [
      opt('single', 'Single Patty', 0, true),
      opt('double', 'Double Patty', 150),
    ]),
    multiple('addons', 'Add-ons', [
      opt('extra-cheese', 'Extra Cheese', 40),
      opt('extra-sauce', 'Extra Sauce', 20),
      opt('egg', 'Add Egg', 30),
    ]),
  ],

  pasta: [
    single('sauce', 'Sauce', true, [
      opt('white', 'White Sauce', 0),
      opt('red', 'Red Sauce', 0),
      opt('spicy', 'Spicy Sauce', 20),
    ]),
    multiple('addons', 'Extras', [
      opt('extra-cheese', 'Extra Cheese', 50),
      opt('extra-chicken', 'Extra Chicken', 90),
    ]),
  ],

  noodles: [
    single('spice', 'Spice level', true, [
      opt('mild', 'Mild', 0, true),
      opt('medium', 'Medium', 0),
      opt('hot', 'Hot', 0),
    ]),
    multiple('addons', 'Extras', [
      opt('egg', 'Extra Egg', 30),
      opt('extra-chicken', 'Extra Chicken', 90),
    ]),
  ],

  chicken: [
    multiple('dips', 'Dips', [
      opt('garlic-mayo', 'Garlic Mayo', 30),
      opt('bbq', 'BBQ Dip', 30),
      opt('hot', 'Hot Sauce', 30),
    ], 2),
  ],

  drink: [
    single('size', 'Size', true, [
      opt('small', 'Small', 0, true),
      opt('medium', 'Medium', 40),
      opt('large', 'Large', 80),
    ]),
  ],

  dessert: [
    multiple('addons', 'Make it extra', [
      opt('ice-cream', 'Scoop of Vanilla Ice Cream', 60),
    ]),
  ],
};
