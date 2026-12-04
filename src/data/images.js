// All photography is real (not AI-generated), served from Unsplash under the Unsplash License
// (https://unsplash.com/license) — free for commercial use, no permission needed.
// Replace with MUsafir CAfe's own photography when available.
const u = (id, w = 1600) =>
  `https://images.unsplash.com/photo-${id}?auto=format&fit=crop&w=${w}&q=80`;

export const img = (id, w) => u(id, w);

export const photos = {
  introPizza: '1628840042765-356cda07504e',
  hero: '1585238342024-78d387f4a707',
  story: '1414235077428-338989a2e8c0',
  storyDetail: '1509042239860-f550ce710b93',
};
