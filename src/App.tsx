import { useState } from 'react';
import { AchievementsView } from './components/AchievementsView.tsx';
import { GestureLabView } from './components/GestureLabView.tsx';
import { InventoryView } from './components/InventoryView.tsx';
import { MainNav, type AppSection } from './components/MainNav.tsx';
import { MissionsView } from './components/MissionsView.tsx';
import { OpenWorldView } from './components/OpenWorldView.tsx';
import { PetRoomView } from './components/PetRoomView.tsx';
import { ProfileAuthModal } from './components/ProfileAuthModal.tsx';
import { SecretMessagesView } from './components/SecretMessagesView.tsx';
import { ShopView } from './components/ShopView.tsx';
import { GameStateProvider, useGameState } from './context/GameStateContext.tsx';

function SpidyShell() {
  const { toastMessage } = useGameState();
  const [section, setSection] = useState<AppSection>('open-world');
  const [profileOpen, setProfileOpen] = useState(false);

  const isViewportSection = section === 'open-world';

  return (
    <div className={`app-shell ${isViewportSection ? 'app-shell--viewport' : ''}`}>
      <MainNav
        activeSection={section}
        onNavigate={setSection}
        onOpenProfile={() => setProfileOpen(true)}
      />

      {section === 'open-world' && <OpenWorldView />}
      {section === 'pet-room' && (
        <PetRoomView onLaunchOpenWorld={() => setSection('open-world')} />
      )}
      {section === 'missions' && (
        <MissionsView onLaunchOpenWorld={() => setSection('open-world')} />
      )}
      {section === 'shop' && <ShopView />}
      {section === 'inventory' && <InventoryView />}
      {section === 'achievements' && <AchievementsView />}
      {section === 'gesture-lab' && <GestureLabView />}
      {section === 'secret-messages' && <SecretMessagesView />}

      {profileOpen && <ProfileAuthModal onClose={() => setProfileOpen(false)} />}

      {toastMessage && (
        <div className="toast-banner" role="status" aria-live="polite">
          {toastMessage}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <GameStateProvider>
      <SpidyShell />
    </GameStateProvider>
  );
}
