// Page listing the developers with links to buy them a coffee.
import './Coffee.css';

// Venmo usernames without the @. add jacobs account here!.
const DEVS = [
  { name: 'Aidan 🦭', handle: 'aidanlss' },
  { name: 'Ammara 🐢', handle: 'Ammara-Amin' },
  { name: 'Chloe 🦄', handle: 'chloelow07' },
  { name: 'Jacob 🙊', handle: null },
  { name: 'Sahar 😽', handle: 'sahar-elk' },
];

export default function Coffee() {
  return (
    <section className="coffee-page">
      <h1>Love RecipeMe?</h1>
      <p className="coffee-subtitle">
        Thank the devs by buying us a coffee! :)
      </p>
      <div className="coffee-buttons">
        {DEVS.map(({ name, handle }) =>
          handle ? (
            <a
              key={name}
              className="secondary-button coffee-link"
              href={`https://venmo.com/u/${handle}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              Thank {name}
            </a>
          ) : (
            <button
              key={name}
              type="button"
              className="secondary-button coffee-link"
              disabled
            >
              Thank {name} (Venmo coming soon)
            </button>
          )
        )}
      </div>
    </section>
  );
}
