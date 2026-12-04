// Single source of truth for brand + business details.
// PLACEHOLDERS: replace address, phone, email, hours and social links with the real ones.
export const site = {
  brand: 'MUsafir CAfe', // exact brand spelling — do not change casing
  tagline: 'Wood-fired pizza and slow coffee for everyone passing through.',
  address: { line1: '12 Caravan Lane', line2: 'Old Market Quarter', city: 'Your City' },
  phone: '+00 000 000 0000',
  email: 'hello@musafircafe.example',
  mapUrl: 'https://maps.google.com/?q=MUsafir+CAfe',
  hours: [
    { days: 'Monday to Thursday', time: '11:00 – 23:00' },
    { days: 'Friday and Saturday', time: '11:00 – 01:00' },
    { days: 'Sunday', time: '10:00 – 23:00' },
  ],
  social: [
    { label: 'Instagram', href: 'https://instagram.com/' },
    { label: 'Facebook', href: 'https://facebook.com/' },
  ],
};

export const nav = [
  { id: 'home', label: 'Home' },
  { id: 'menu', label: 'Our Menu', href: '#menu-book' }, // opens the digital menu book
  { id: 'story', label: 'Our Story' },
  { id: 'gallery', label: 'Gallery' },
  { id: 'contact', label: 'Contact' },
];
