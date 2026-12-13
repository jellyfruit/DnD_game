import { CoverScreen } from './components/CoverScreen';
import { LibraryScreen } from './components/LibraryScreen';
import { PartyBuilder } from './components/PartyBuilder';
import { AdventureScreen } from './components/AdventureScreen';
import { createMemoryStorage, type StorageLike } from './engine/saveManager';
import { createRegistry } from './modules';
import { useEffect } from 'react';
import { installAudioUnlock } from './engine/soundEngine';
import { installTactileFeel } from './components/tactile';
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

const storage = browserStorage();
const store = createGameStore(createRegistry(), storage, Math.random, Date.now, 1250, typeof window !== 'undefined' && new URLSearchParams(window.location.search).has('unlock'));

export function App() {
  const screen = useGame(store, (s) => s.screen);
  useEffect(() => { installAudioUnlock(); installTactileFeel(); }, []);
  if (screen === 'party') return <PartyBuilder store={store} />;
  if (screen === 'playing') return <AdventureScreen store={store} />;
  if (screen === 'library') return <LibraryScreen store={store} />;
  return <CoverScreen store={store} storage={storage} />;
}
