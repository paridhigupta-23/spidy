import { Check } from 'lucide-react';
import { useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';

type FilterTab = 'all' | 'room' | 'decoration' | 'suit' | 'upgrade';

export function ShopView() {
  const { profile, catalog, purchaseItem } = useGameState();
  const [filter, setFilter] = useState<FilterTab>('all');
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered =
    filter === 'all' ? catalog : catalog.filter((item) => item.category === filter);

  const handleBuy = async (id: string) => {
    setBusyId(id);
    await purchaseItem(id);
    setBusyId(null);
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">Hero Studio Shop</h1>
            <p>Unlock room themes, decorations, 3D Spider-Man suits, and web-shooter upgrades using Web Coins.</p>
          </div>
          <div className="meta-line">
            <span>Balance:</span>
            <strong className="mono" style={{ color: 'var(--coin-gold)', fontSize: '1.05rem' }}>
              {profile.coins} Web Coins
            </strong>
          </div>
        </div>

        <div style={{ marginBottom: 24 }}>
          <div className="segmented" role="tablist" aria-label="Shop categories">
            {(
              [
                ['all', 'All Items'],
                ['room', 'Room Themes'],
                ['decoration', 'Decorations'],
                ['suit', '3D Suits'],
                ['upgrade', 'Upgrades'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={filter === key}
                className={`segmented__btn ${filter === key ? 'segmented__btn--active' : ''}`}
                onClick={() => setFilter(key)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="card-grid">
          {filtered.map((item) => {
            const owned = profile.ownedItems.includes(item.id);
            const canAfford = profile.coins >= item.cost;

            return (
              <article key={item.id} className="item-card">
                <div>
                  <div className="meta-line" style={{ marginBottom: 6 }}>
                    <span>{item.category.toUpperCase()}</span>
                  </div>
                  <h2 className="item-card__title">{item.name}</h2>
                  <p className="item-card__desc">{item.desc}</p>

                  {item.suitColors && (
                    <div className="suit-swatch-row" aria-label="Suit color palette">
                      <span
                        className="suit-swatch"
                        style={{ background: item.suitColors.primary }}
                        title="Primary suit color"
                      />
                      <span
                        className="suit-swatch"
                        style={{ background: item.suitColors.secondary }}
                        title="Secondary suit color"
                      />
                      <span
                        className="suit-swatch"
                        style={{ background: item.suitColors.lens }}
                        title="Optical lens tint"
                      />
                    </div>
                  )}
                </div>

                <div className="item-card__footer">
                  <span className="mono" style={{ color: 'var(--coin-gold)', fontWeight: 600 }}>
                    {item.cost === 0 ? 'Starter' : `${item.cost} Coins`}
                  </span>

                  {owned ? (
                    <span className="meta-line" style={{ color: '#10b981', fontWeight: 600 }}>
                      <Check size={15} />
                      Owned
                    </span>
                  ) : (
                    <button
                      type="button"
                      className="btn btn--primary btn--sm"
                      disabled={!canAfford || busyId === item.id}
                      onClick={() => handleBuy(item.id)}
                    >
                      {busyId === item.id ? 'Unlocking...' : canAfford ? 'Purchase' : 'Need Coins'}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </div>
    </div>
  );
}
