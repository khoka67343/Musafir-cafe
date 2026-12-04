import { site } from '../config/site.js';

export default function Contact() {
  const tel = site.phone.replace(/\s/g, '');
  return (
    <section id="contact" className="section contact" aria-labelledby="contact-title">
      <div className="wrap contact-grid">
        <div>
          <h2 id="contact-title">Come in, sit down</h2>
          <p className="contact-lede">Walk-ins are always welcome. For tables of six or more, call ahead and we will keep one ready.</p>
          <div className="contact-ctas">
            <a className="btn" href={`tel:${tel}`}>Call {site.phone}</a>
            <a className="btn btn--ghost" href={site.mapUrl} target="_blank" rel="noopener noreferrer">Get directions</a>
          </div>
        </div>
        <div className="contact-details">
          <div>
            <h3>Address</h3>
            <address>
              {site.address.line1}<br />{site.address.line2}<br />{site.address.city}
            </address>
          </div>
          <div>
            <h3>Hours</h3>
            <dl className="hours">
              {site.hours.map((h) => (
                <div key={h.days}><dt>{h.days}</dt><dd>{h.time}</dd></div>
              ))}
            </dl>
          </div>
          <div>
            <h3>Write to us</h3>
            <a href={`mailto:${site.email}`}>{site.email}</a>
          </div>
        </div>
      </div>
    </section>
  );
}
