import { CartridgeSelector } from './components/CartridgeSelector';
import { PartyBuilder } from './components/PartyBuilder';
import { AdventureScreen } from './components/AdventureScreen';
import { createMemoryStorage, type StorageLike } from './engine/saveManager';
import { createRegistry } from './modules';
import { createGameStore, useGame } from './store/gameStore';

function browserStorage(): StorageLike {
  try {
    const probe = '__adv_probe__';
    window.localStorage.setItem(probe, '1');
    window.localStorage.removeItem(probe);
    return window.localStorage;
  } catch {
    return createMemoryStorage(); // private mode or blocked storage: play without saving
  }
}

const store = createGameStore(createRegistry(), browserStorage(), Math.random, Date.now, 450, typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('unlock'));

export function App() {
  const screen = useGame(store, (s) => s.screen);
  if (screen === 'party') return <PartyBuilder store={store} />;
  if (screen === 'playing') return <AdventureScreen store={store} />;
  return <CartridgeSelector store={store} />;
}
