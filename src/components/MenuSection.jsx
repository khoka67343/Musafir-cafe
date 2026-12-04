import { categories, menu, signatureIds } from '../data/menu.js';
import { formatPrice } from '../config/ordering.js';
import { img } from '../data/images.js';

const byId = Object.fromEntries(menu.map((m) => [m.id, m]));

export default function MenuSection() {
  const stops = signatureIds.map((id) => byId[id]);

  return (
    <section id="menu" className="section menu" aria-labelledby="menu-title">
      <div className="wrap">
        <header className="section-head">
          <h2 id="menu-title">Our menu</h2>
          <p>Three dishes we would order for you on a first visit, then everything else on the card.</p>
        </header>

        <ol className="route" aria-label="Signature dishes">
          {stops.map((dish, i) => (
            <li key={dish.id} className={`stop ${i % 2 ? 'stop--right' : ''}`}>
              <figure className="stop-plate">
                <img src={img(dish.photo, 800)} alt={dish.name} loading="lazy" width="800" height="800" />
              </figure>
              <div className="stop-text">
                <p className="stop-num" aria-hidden="true">Stop {i + 1}</p>
                <h3>{dish.name}</h3>
                <p>{dish.description}</p>
                <p className="stop-price">{formatPrice(dish.price)}</p>
              </div>
            </li>
          ))}
        </ol>

        <div className="card" id="full-menu">
          <h3 className="card-title">The full card</h3>
          <div className="card-cols">
            {categories.map((cat) => (
              <div key={cat.id} className="card-col">
                <h4>{cat.label}</h4>
                <ul>
                  {menu.filter((m) => m.category === cat.id).map((m) => (
                    <li key={m.id}>
                      <p className="card-line">
                        <span className="card-name">{m.name}</span>
                        <span className="card-dots" aria-hidden="true" />
                        <span className="card-price">{formatPrice(m.price)}</span>
                      </p>
                      <p className="card-desc">
                        {m.description}
                        {m.tags.includes('vegetarian') && <span className="tag">Vegetarian</span>}
                        {m.tags.includes('spicy') && <span className="tag tag--hot">Spicy</span>}
                      </p>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
          <p className="card-book">
            <a className="btn" href="#menu-book">Explore the full menu book</a>
          </p>
          <p className="card-note">Customise dishes and build your order in the menu book. Online checkout opens soon; until then, order in the café or call ahead for takeaway.</p>
        </div>
      </div>
    </section>
  );
}
