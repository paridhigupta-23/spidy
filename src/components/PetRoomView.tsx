import { Compass, Heart, Moon, Pizza, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { useGameState } from '../context/GameStateContext.tsx';
import {
  evaluatePetMood,
  getActionReaction,
  getContextualPetDialogue,
} from '../pet/petLogic.ts';

interface PetRoomViewProps {
  onLaunchOpenWorld: () => void;
}

export function PetRoomView({ onLaunchOpenWorld }: PetRoomViewProps) {
  const { profile, performPetAction, activeSuitPalette, showToast } = useGameState();
  const [speech, setSpeech] = useState<string>(
    'Welcome back to the loft! Ready for pizza, a power nap, or a skyline patrol?'
  );
  const [excited, setExcited] = useState(false);

  const moodInfo = evaluatePetMood(profile.pet);
  const owned = profile.ownedItems;

  const triggerExcitement = (line: string) => {
    setSpeech(line);
    setExcited(true);
    window.setTimeout(() => setExcited(false), 600);
  };

  const handleAction = async (action: 'feed' | 'rest' | 'play' | 'compliment') => {
    if (action === 'feed' && profile.pet.hunger >= 100) {
      triggerExcitement("I'm full! Save me a slice for later.");
      showToast("Spidey's snack level is already full!");
      return;
    }
    if (action === 'play' && profile.pet.energy < 12) {
      triggerExcitement('I am running low on energy. Let me rest first?');
      showToast('Spidey needs a little rest before playing.');
      return;
    }

    const ok = await performPetAction(action);
    if (ok) {
      const reaction = getActionReaction(action);
      triggerExcitement(reaction.speech);
      showToast(reaction.toast);
    }
  };

  const handleTalk = () => {
    triggerExcitement(getContextualPetDialogue(profile));
  };

  const roomClass =
    profile.activeRoom === 'classic' ? '' : `pet-stage--${profile.activeRoom}`;

  return (
    <div className="page-scroll">
      <div className="page-container">
        <div className="page-header">
          <div>
            <h1 className="display-title">
              {profile.activeRoom === 'classic'
                ? "Spidey's Room"
                : `Spidey's ${profile.activeRoom.charAt(0).toUpperCase() + profile.activeRoom.slice(1)} Room`}
            </h1>
            <p>{moodInfo.summary}</p>
          </div>
          <div className="meta-line">
            <span>Mood: <strong>{moodInfo.mood}</strong></span>
            <span className="meta-sep">/</span>
            <span>Personality: <strong>{profile.pet.personality}</strong></span>
            <span className="meta-sep">/</span>
            <span className="mono" style={{ color: 'var(--coin-gold)' }}>
              {profile.coins} Web Coins
            </span>
          </div>
        </div>

        <div className="pet-layout">
          {/* Interactive Living Pet Room Stage */}
          <div className={`pet-stage ${roomClass}`}>
            <div className="pet-stage__top">
              <div className="pet-room-decor">
                <span>Theme: {profile.activeRoom}</span>
                {owned.includes('poster') && <span>· Wall Poster</span>}
                {owned.includes('neon') && <span>· Neon Skyline Strip</span>}
                {owned.includes('comfy') && <span>· Hero Blanket</span>}
                {owned.includes('comic') && <span>· Comic Shelf</span>}
                {owned.includes('plant') && <span>· Desk Plant</span>}
                {owned.includes('headphones') && <span>· Hero Headphones</span>}
              </div>
              <button
                type="button"
                className="btn btn--ghost btn--sm"
                onClick={handleTalk}
              >
                Talk to Spidey
              </button>
            </div>

            <div className="pet-speech" role="status" aria-live="polite">
              {speech}
            </div>

            <div
              className={`pet-character-wrap ${excited ? 'pet-character-wrap--excited' : ''}`}
              onClick={handleTalk}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') handleTalk();
              }}
              aria-label="Interact with Spidey"
            >
              {/* Expressive athletic Spider-Man SVG styled with currently equipped suit colors */}
              <svg
                viewBox="0 0 180 220"
                className="pet-character-svg"
                role="img"
                aria-label="Spidey virtual pet character"
              >
                {/* Room decorations SVG silhouettes */}
                {owned.includes('neon') && (
                  <rect x="14" y="14" width="152" height="4" rx="2" fill="#38bdf8" opacity="0.8" />
                )}
                {owned.includes('plant') && (
                  <g transform="translate(136, 152)">
                    <rect x="6" y="24" width="22" height="18" rx="3" fill="#b45309" />
                    <ellipse cx="17" cy="18" rx="12" ry="10" fill="#10b981" />
                    <ellipse cx="11" cy="12" rx="7" ry="8" fill="#34d399" />
                  </g>
                )}

                {/* Floor shadow */}
                <ellipse cx="90" cy="202" rx="44" ry="9" fill="rgba(0,0,0,0.45)" />

                {/* Athletic Legs */}
                <rect x="68" y="132" width="18" height="46" rx="7" fill={activeSuitPalette.secondary} />
                <rect x="94" y="132" width="18" height="46" rx="7" fill={activeSuitPalette.secondary} />
                <rect x="65" y="172" width="22" height="22" rx="6" fill={activeSuitPalette.primary} />
                <rect x="93" y="172" width="22" height="22" rx="6" fill={activeSuitPalette.primary} />

                {/* Tapered Athletic Torso */}
                <path
                  d="M62 76 L118 76 L111 136 L69 136 Z"
                  fill={activeSuitPalette.primary}
                />
                <rect x="62" y="96" width="10" height="36" rx="4" fill={activeSuitPalette.secondary} />
                <rect x="108" y="96" width="10" height="36" rx="4" fill={activeSuitPalette.secondary} />
                {/* Chest Spider Emblem */}
                <polygon points="90,92 97,104 90,116 83,104" fill={activeSuitPalette.accent} />

                {/* Arms */}
                <rect x="44" y="80" width="16" height="54" rx="8" fill={activeSuitPalette.primary} />
                <rect x="120" y="80" width="16" height="54" rx="8" fill={activeSuitPalette.primary} />

                {/* Sculpted Mask Head */}
                <ellipse cx="90" cy="48" rx="26" ry="29" fill={activeSuitPalette.primary} />
                {/* Subtle Web Lines */}
                <line x1="90" y1="20" x2="90" y2="75" stroke={activeSuitPalette.accent} strokeWidth="1.2" opacity="0.45" />
                <line x1="65" y1="48" x2="115" y2="48" stroke={activeSuitPalette.accent} strokeWidth="1.2" opacity="0.45" />

                {/* Expressive Lenses */}
                <path
                  d="M68 42 Q76 34 85 45 Q77 56 68 42 Z"
                  fill={activeSuitPalette.lens}
                  stroke={activeSuitPalette.accent}
                  strokeWidth="2.5"
                />
                <path
                  d="M112 42 Q104 34 95 45 Q103 56 112 42 Z"
                  fill={activeSuitPalette.lens}
                  stroke={activeSuitPalette.accent}
                  strokeWidth="2.5"
                />

                {/* Owned Hero Headphones */}
                {owned.includes('headphones') && (
                  <g>
                    <path d="M62 46 A28 28 0 0 1 118 46" fill="none" stroke="#94a3b8" strokeWidth="4" />
                    <rect x="57" y="40" width="8" height="18" rx="4" fill="#38bdf8" />
                    <rect x="115" y="40" width="8" height="18" rx="4" fill="#38bdf8" />
                  </g>
                )}
              </svg>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', marginTop: 4 }}>
                Click Spidey to chat
              </span>
            </div>
          </div>

          {/* Right Panel: Pet Vitals + Care Actions */}
          <div className="surface-panel pet-controls-panel">
            <div>
              <h2 className="display-title" style={{ margin: '0 0 16px', fontSize: '1.15rem' }}>
                Pet Vitals &amp; Bond
              </h2>
              <div className="stat-bar-list">
                <div>
                  <div className="stat-row__head">
                    <span>Hunger / Snacks</span>
                    <span className="mono">{profile.pet.hunger}%</span>
                  </div>
                  <div className="stat-row__track">
                    <div
                      className="stat-row__fill"
                      style={{ width: `${profile.pet.hunger}%`, background: '#f59e0b' }}
                    />
                  </div>
                </div>

                <div>
                  <div className="stat-row__head">
                    <span>Energy</span>
                    <span className="mono">{profile.pet.energy}%</span>
                  </div>
                  <div className="stat-row__track">
                    <div
                      className="stat-row__fill"
                      style={{ width: `${profile.pet.energy}%`, background: '#38bdf8' }}
                    />
                  </div>
                </div>

                <div>
                  <div className="stat-row__head">
                    <span>Happiness / Mood</span>
                    <span className="mono">{profile.pet.happiness}%</span>
                  </div>
                  <div className="stat-row__track">
                    <div
                      className="stat-row__fill"
                      style={{ width: `${profile.pet.happiness}%`, background: '#10b981' }}
                    />
                  </div>
                </div>

                <div>
                  <div className="stat-row__head">
                    <span>Affection</span>
                    <span className="mono">{profile.pet.affection}%</span>
                  </div>
                  <div className="stat-row__track">
                    <div
                      className="stat-row__fill"
                      style={{ width: `${profile.pet.affection}%`, background: '#dc2638' }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div>
              <div className="pet-action-grid" style={{ marginBottom: 14 }}>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => handleAction('feed')}
                >
                  <Pizza size={16} />
                  Feed Pizza
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => handleAction('rest')}
                >
                  <Moon size={16} />
                  Rest
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => handleAction('play')}
                >
                  <Sparkles size={16} />
                  Play
                </button>
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => handleAction('compliment')}
                >
                  <Heart size={16} />
                  Compliment
                </button>
              </div>

              <button
                type="button"
                className="btn btn--primary"
                style={{ width: '100%' }}
                onClick={onLaunchOpenWorld}
              >
                <Compass size={16} />
                Patrol 3D Midtown for Web Coins
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
