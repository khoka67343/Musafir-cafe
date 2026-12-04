import { img, photos } from '../data/images.js';

export default function Story() {
  return (
    <section id="story" className="section story" aria-labelledby="story-title">
      <div className="wrap story-grid">
        <div className="story-media">
          <img className="story-main" src={img(photos.story, 1200)} alt="Plates going out to a full table during dinner service" loading="lazy" />
          <img className="story-inset" src={img(photos.storyDetail, 700)} alt="A latte with rosetta art on the bar" loading="lazy" />
        </div>
        <div className="story-text">
          <h2 id="story-title">Musafir means traveller</h2>
          <p className="story-lede">
            We named the café for the people who pass through it: students on a long night, families on a Sunday,
            friends meeting halfway, strangers who come back as regulars.
          </p>
          <p>
            The kitchen is built around one oven. It runs hot enough to bake a pizza in ninety seconds, and we feed it
            dough that has rested for three days, so the crust blisters and stays light. The coffee bar keeps a slower
            pace: beans roasted in small batches, brewed one cup at a time.
          </p>
          <p>
            Nothing on the menu is complicated. It is the food we would want after a long journey, made carefully and
            served without hurry.
          </p>
          <dl className="story-facts">
            <div><dt>Dough rest</dt><dd>72 hours</dd></div>
            <div><dt>Oven heat</dt><dd>450°C</dd></div>
            <div><dt>Bake time</dt><dd>90 seconds</dd></div>
          </dl>
        </div>
      </div>
    </section>
  );
}
