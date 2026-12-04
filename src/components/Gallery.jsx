import { img } from '../data/images.js';

const shots = [
  { id: '1600565193348-f74bd3c7ccdf', alt: 'A chef working over a tall flame in the kitchen', cap: 'The kitchen at full heat', size: 'tall' },
  { id: '1517248135467-4c7edcad34c4', alt: 'The dining room in the evening, low lights over dark tables', cap: 'The dining room', size: 'wide' },
  { id: '1541745537411-b8046dc6d66c', alt: 'A slice of pizza lifted with a long pull of melted cheese', cap: 'The cheese pull', size: '' },
  { id: '1571877227200-a0d98ea607e9', alt: 'A layered chocolate dessert on a plate', cap: 'Something sweet', size: '' },
  { id: '1554118811-1e0d58224f24', alt: 'The coffee bar with espresso machine and pendant lights', cap: 'The coffee bar', size: 'wide' },
];

export default function Gallery() {
  return (
    <section id="gallery" className="section gallery" aria-labelledby="gallery-title">
      <div className="wrap">
        <header className="section-head">
          <h2 id="gallery-title">Gallery</h2>
          <p>The oven, the bar and the room, on an ordinary evening.</p>
        </header>
        <div className="gallery-grid">
          {shots.map((s) => (
            <figure key={s.id} className={`shot ${s.size ? `shot--${s.size}` : ''}`}>
              <img src={img(s.id, 1100)} alt={s.alt} loading="lazy" />
              <figcaption>{s.cap}</figcaption>
            </figure>
          ))}
        </div>
      </div>
    </section>
  );
}
