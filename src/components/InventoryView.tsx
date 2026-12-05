import { Check } from 'lucide-react';
import { useGameState } from '../context/GameStateContext.tsx';

export function InventoryView() {
  const { profile, catalog, equipItem } = useGameState();

  const ownedCatalog = catalog.filter((item) => profile.ownedItems.includes(item.id));
  const suits = ownedCatalog.filter((i) => i.category === 'suit');
  const rooms = ownedCatalog.filter((i) => i.category === 'room');
  const gear = ownedCatalog.filter((i) => i.category === 'decoration' || i.category === 'upgrade');

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">Hero Inventory &amp; Loadout</h1>
            <p>Equip unlocked 3D suits for Midtown patrol and switch your Pet Room theme anytime.</p>
          </div>
          <div className="meta-line mono">
            <span>{ownedCatalog.length} / {catalog.length} Items Unlocked</span>
          </div>
        </div>

        <h2 className="display-title" style={{ margin: '0 0 14px', fontSize: '1.15rem' }}>
          3D Patrol Suits
        </h2>
        <div className="card-grid" style={{ marginBottom: 32 }}>
          {suits.map((suit) => {
            const active = profile.activeSuit === suit.id;
            return (
              <article key={suit.id} className="item-card">
                <div>
                  <h3 className="item-card__title">{suit.name}</h3>
                  <p className="item-card__desc">{suit.desc}</p>
                  {suit.suitColors && (
                    <div className="suit-swatch-row">
                      <span className="suit-swatch" style={{ background: suit.suitColors.primary }} />
                      <span className="suit-swatch" style={{ background: suit.suitColors.secondary }} />
                      <span className="suit-swatch" style={{ background: suit.suitColors.lens }} />
                    </div>
                  )}
                </div>
                <div className="item-card__footer">
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    {active ? 'Active in 3D World & Pet Room' : 'Ready to equip'}
                  </span>
                  <button
                    type="button"
                    className={active ? 'btn btn--ghost btn--sm' : 'btn btn--cobalt btn--sm'}
                    disabled={active}
                    onClick={() => equipItem({ suitId: suit.id })}
                  >
                    {active ? (
                      <>
                        <Check size={14} /> Equipped
                      </>
                    ) : (
                      'Equip Suit'
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <h2 className="display-title" style={{ margin: '0 0 14px', fontSize: '1.15rem' }}>
          Pet Room Themes
        </h2>
        <div className="card-grid" style={{ marginBottom: 32 }}>
          {rooms.map((room) => {
            const active = profile.activeRoom === room.roomTheme;
            return (
              <article key={room.id} className="item-card">
                <div>
                  <h3 className="item-card__title">{room.name}</h3>
                  <p className="item-card__desc">{room.desc}</p>
                </div>
                <div className="item-card__footer">
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                    Theme: {room.roomTheme}
                  </span>
                  <button
                    type="button"
                    className={active ? 'btn btn--ghost btn--sm' : 'btn btn--cobalt btn--sm'}
                    disabled={active || !room.roomTheme}
                    onClick={() => room.roomTheme && equipItem({ roomTheme: room.roomTheme })}
                  >
                    {active ? (
                      <>
                        <Check size={14} /> Active
                      </>
                    ) : (
                      'Apply Theme'
                    )}
                  </button>
                </div>
              </article>
            );
          })}
        </div>

        <h2 className="display-title" style={{ margin: '0 0 14px', fontSize: '1.15rem' }}>
          Decorations &amp; Passive Upgrades
        </h2>
        {gear.length === 0 ? (
          <p style={{ color: 'var(--text-secondary)' }}>
            No extra decorations or web upgrades owned yet. Visit the Shop to unlock them.
          </p>
        ) : (
          <div className="card-grid">
            {gear.map((item) => (
              <article key={item.id} className="item-card">
                <div>
                  <h3 className="item-card__title">{item.name}</h3>
                  <p className="item-card__desc">{item.desc}</p>
                </div>
                <span style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 600 }}>
                  Automatically Active
                </span>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
