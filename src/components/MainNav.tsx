import { Shield } from 'lucide-react';
import { useGameState } from '../context/GameStateContext.tsx';

export type AppSection =
  | 'open-world'
  | 'pet-room'
  | 'missions'
  | 'shop'
  | 'inventory'
  | 'achievements'
  | 'gesture-lab'
  | 'secret-messages';

interface MainNavProps {
  activeSection: AppSection;
  onNavigate: (section: AppSection) => void;
  onOpenProfile: () => void;
}

const NAV_ITEMS: Array<{ id: AppSection; label: string }> = [
  { id: 'open-world', label: 'Open World' },
  { id: 'pet-room', label: 'Pet Room' },
  { id: 'missions', label: 'Missions' },
  { id: 'shop', label: 'Shop' },
  { id: 'inventory', label: 'Inventory' },
  { id: 'achievements', label: 'Achievements' },
  { id: 'gesture-lab', label: 'Gesture Lab' },
  { id: 'secret-messages', label: 'Secret Messages' },
];

export function MainNav({ activeSection, onNavigate, onOpenProfile }: MainNavProps) {
  const { profile, isAuthenticated } = useGameState();

  return (
    <header className="top-nav">
      <button
        type="button"
        className="top-nav__brand"
        onClick={() => onNavigate('open-world')}
      >
        <span className="top-nav__brand-mark" aria-hidden="true">
          <Shield size={15} />
        </span>
        SPIDY
      </button>

      <nav className="top-nav__links" aria-label="Main game navigation">
        {NAV_ITEMS.map((item) => (
          <button
            key={item.id}
            type="button"
            className={`nav-link ${activeSection === item.id ? 'nav-link--active' : ''}`}
            onClick={() => onNavigate(item.id)}
          >
            {item.label}
          </button>
        ))}
      </nav>

      <div className="top-nav__action">
        <button
          type="button"
          className="btn btn--secondary btn--sm"
          onClick={onOpenProfile}
        >
          {isAuthenticated ? `${profile.displayName} · Lv ${profile.stats.level}` : 'Hero Profile'}
        </button>
      </div>
    </header>
  );
}
