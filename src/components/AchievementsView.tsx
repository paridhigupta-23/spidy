import { Award, CheckCircle2 } from 'lucide-react';
import { useGameState } from '../context/GameStateContext.tsx';

export function AchievementsView() {
  const { profile, achievements, claimAchievement } = useGameState();

  const getMetricValue = (metric: (typeof achievements)[number]['metric']) => {
    if (metric === 'itemsOwned') return profile.ownedItems.length;
    return profile.stats[metric];
  };

  const claimedCount = profile.claimedAchievements.length;

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">Hero Achievements</h1>
            <p>Milestones connecting your 3D Open World mastery and Pet Room bond.</p>
          </div>
          <div className="meta-line mono">
            <span>{claimedCount} / {achievements.length} Claimed</span>
          </div>
        </div>

        <div className="card-grid">
          {achievements.map((ach) => {
            const val = getMetricValue(ach.metric);
            const pct = Math.min(100, Math.round((val / ach.threshold) * 100));
            const claimed = profile.claimedAchievements.includes(ach.id);
            const ready = val >= ach.threshold && !claimed;

            return (
              <article key={ach.id} className="item-card">
                <div>
                  <div className="meta-line" style={{ marginBottom: 6 }}>
                    <Award size={14} style={{ color: 'var(--coin-gold)' }} />
                    <span className="mono" style={{ color: 'var(--coin-gold)' }}>
                      +{ach.rewardCoins} Coins
                    </span>
                  </div>
                  <h2 className="item-card__title">{ach.title}</h2>
                  <p className="item-card__desc">{ach.description}</p>
                </div>

                <div>
                  <div className="stat-row__head" style={{ fontSize: '0.8rem' }}>
                    <span>Milestone</span>
                    <span className="mono">
                      {Math.min(val, ach.threshold)} / {ach.threshold}
                    </span>
                  </div>
                  <div className="stat-row__track" style={{ marginBottom: 14 }}>
                    <div
                      className="stat-row__fill"
                      style={{
                        width: `${pct}%`,
                        background: claimed ? '#10b981' : '#2563eb',
                      }}
                    />
                  </div>

                  {claimed ? (
                    <span className="meta-line" style={{ color: '#10b981', fontWeight: 600 }}>
                      <CheckCircle2 size={15} />
                      Unlocked
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={ready ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
                      disabled={!ready}
                      onClick={() => claimAchievement(ach.id)}
                    >
                      {ready ? 'Claim Milestone' : 'Locked'}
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
