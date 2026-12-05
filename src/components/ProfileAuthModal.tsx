import { LogOut, RotateCcw, UserCheck, X } from 'lucide-react';
import { useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';

interface ProfileAuthModalProps {
  onClose: () => void;
}

export function ProfileAuthModal({ onClose }: ProfileAuthModalProps) {
  const { profile, isAuthenticated, login, register, logout, resetWorld } = useGameState();
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (authMode === 'login') {
        await login(username, password);
      } else {
        await register(username, password, displayName || username);
      }
      setUsername('');
      setPassword('');
      setDisplayName('');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h2>Player Profile &amp; Account</h2>
          <button
            type="button"
            className="btn btn--ghost btn--sm"
            onClick={onClose}
            aria-label="Close profile dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div
          style={{
            padding: '14px 16px',
            background: '#0b1222',
            border: '1px solid var(--border-subtle)',
            borderRadius: 'var(--radius-md)',
            marginBottom: 20,
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <div>
              <strong style={{ fontSize: '1.05rem' }}>{profile.displayName}</strong>
              <div className="meta-line" style={{ marginTop: 2 }}>
                <span>{isAuthenticated ? `@${profile.username} · Cloud Synced` : 'Local Guest Mode'}</span>
                <span className="meta-sep">·</span>
                <span className="mono">Level {profile.stats.level}</span>
              </div>
            </div>
            <div className="mono" style={{ color: 'var(--coin-gold)', fontWeight: 600 }}>
              {profile.coins} Coins
            </div>
          </div>

          <div
            className="meta-line mono"
            style={{
              marginTop: 12,
              paddingTop: 10,
              borderTop: '1px solid var(--border-subtle)',
              fontSize: '0.78rem',
            }}
          >
            <span>XP {profile.stats.xp}</span>
            <span className="meta-sep">·</span>
            <span>Swings {profile.stats.totalSwings}</span>
            <span className="meta-sep">·</span>
            <span>Drones {profile.stats.totalEnemiesDefeated}</span>
            <span className="meta-sep">·</span>
            <span>Rooftops {profile.stats.rooftopsReached}</span>
          </div>
        </div>

        {isAuthenticated ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div className="meta-line" style={{ color: '#10b981' }}>
              <UserCheck size={16} />
              <span>Progress, coins, pet stats, and inventory are synced with the backend server.</span>
            </div>
            <button type="button" className="btn btn--secondary" onClick={logout}>
              <LogOut size={15} />
              Sign Out
            </button>
          </div>
        ) : (
          <div>
            <div className="segmented" style={{ marginBottom: 16 }}>
              <button
                type="button"
                className={`segmented__btn ${authMode === 'login' ? 'segmented__btn--active' : ''}`}
                onClick={() => {
                  setAuthMode('login');
                  setError(null);
                }}
              >
                Sign In
              </button>
              <button
                type="button"
                className={`segmented__btn ${authMode === 'register' ? 'segmented__btn--active' : ''}`}
                onClick={() => {
                  setAuthMode('register');
                  setError(null);
                }}
              >
                Create Account
              </button>
            </div>

            <form onSubmit={handleSubmit}>
              <div className="form-field">
                <label htmlFor="auth-username">Username</label>
                <input
                  id="auth-username"
                  type="text"
                  className="form-input"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="spidey_hero"
                  required
                />
              </div>

              {authMode === 'register' && (
                <div className="form-field">
                  <label htmlFor="auth-display">Hero Display Name</label>
                  <input
                    id="auth-display"
                    type="text"
                    className="form-input"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Friendly Neighbour"
                  />
                </div>
              )}

              <div className="form-field">
                <label htmlFor="auth-password">Password</label>
                <input
                  id="auth-password"
                  type="password"
                  className="form-input"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  minLength={6}
                  required
                />
              </div>

              {error && <div className="form-error">{error}</div>}

              <button type="submit" className="btn btn--primary" style={{ width: '100%' }} disabled={busy}>
                {busy
                  ? 'Please wait...'
                  : authMode === 'login'
                    ? 'Sign In & Sync Profile'
                    : 'Register Hero Account'}
              </button>
            </form>
          </div>
        )}

        <div
          style={{
            marginTop: 22,
            paddingTop: 16,
            borderTop: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 10,
          }}
        >
          {!confirmReset ? (
            <button
              type="button"
              className="btn btn--ghost btn--sm"
              onClick={() => setConfirmReset(true)}
            >
              <RotateCcw size={14} />
              Reset World Progress
            </button>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span style={{ fontSize: '0.8rem', color: '#fca5a5' }}>Reset coins &amp; items?</span>
              <button
                type="button"
                className="btn btn--primary btn--sm"
                onClick={async () => {
                  await resetWorld();
                  setConfirmReset(false);
                }}
              >
                Confirm Reset
              </button>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={() => setConfirmReset(false)}
              >
                Cancel
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
