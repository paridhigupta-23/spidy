import { CheckCircle2, Compass } from 'lucide-react';
import { useGameState } from '../context/GameStateContext.tsx';

interface MissionsViewProps {
  onLaunchOpenWorld: () => void;
}

export function MissionsView({ onLaunchOpenWorld }: MissionsViewProps) {
  const { profile, missions, claimMission } = useGameState();

  const getProgress = (type: (typeof missions)[number]['objectiveType']) => {
    switch (type) {
      case 'coins_collected':
        return profile.stats.totalCoinsCollected;
      case 'enemies_defeated':
        return profile.stats.totalEnemiesDefeated;
      case 'web_swings':
        return profile.stats.totalSwings;
      case 'rooftops_visited':
        return profile.stats.rooftopsReached;
      case 'pet_actions':
        return profile.stats.petCareCount;
    }
  };

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">Midtown Missions</h1>
            <p>Complete objectives in the 3D Open World and Pet Room to earn Web Coins and Hero XP.</p>
          </div>
          <button type="button" className="btn btn--primary" onClick={onLaunchOpenWorld}>
            <Compass size={16} />
            Enter Open World
          </button>
        </div>

        <div className="card-grid">
          {missions.map((mission) => {
            const current = getProgress(mission.objectiveType);
            const pct = Math.min(100, Math.round((current / mission.target) * 100));
            const claimed = profile.claimedMissions.includes(mission.id);
            const ready = current >= mission.target && !claimed;

            return (
              <article key={mission.id} className="item-card">
                <div>
                  <div className="meta-line" style={{ marginBottom: 6 }}>
                    <span className="mono" style={{ color: 'var(--coin-gold)' }}>
                      +{mission.rewardCoins} Coins
                    </span>
                    <span className="meta-sep">·</span>
                    <span className="mono">+{mission.rewardXp} XP</span>
                  </div>
                  <h2 className="item-card__title">{mission.title}</h2>
                  <p className="item-card__desc">{mission.description}</p>
                </div>

                <div>
                  <div className="stat-row__head" style={{ fontSize: '0.8rem' }}>
                    <span>Progress</span>
                    <span className="mono">
                      {Math.min(current, mission.target)} / {mission.target}
                    </span>
                  </div>
                  <div className="stat-row__track" style={{ marginBottom: 14 }}>
                    <div
                      className="stat-row__fill"
                      style={{
                        width: `${pct}%`,
                        background: claimed ? '#10b981' : '#dc2638',
                      }}
                    />
                  </div>

                  {claimed ? (
                    <span className="meta-line" style={{ color: '#10b981', fontWeight: 600 }}>
                      <CheckCircle2 size={15} />
                      Reward Claimed
                    </span>
                  ) : (
                    <button
                      type="button"
                      className={ready ? 'btn btn--primary btn--sm' : 'btn btn--secondary btn--sm'}
                      disabled={!ready}
                      onClick={() => claimMission(mission.id)}
                    >
                      {ready ? 'Claim Reward' : 'In Progress'}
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
