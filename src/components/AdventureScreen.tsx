import { useEffect, useMemo, useState } from 'react';
import { heroesReadyToLevel } from '../engine/adventure';
import { createAssetResolver } from '../engine/moduleLoader';
import { assetUrlsFor } from '../modules';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';
import { LevelUpPanel, StickerAlbum } from './HubPanels';
import { CheckPanel } from './stage/CheckPanel';
import { installAudioUnlock, isMuted, setMuted } from './stage/sfx';
import { Stage } from './stage/Stage';
import { StoryScroll } from './stage/StoryScroll';
import '../styles/stage.css';

/** The adventure: face-off stage on top (65%), storyteller scroll below (35%). */
export function AdventureScreen({ store }: { store: GameStore }) {
  const slot = useGame(store, (s) => s.slot);
  const cartridge = useGame(store, (s) => s.cartridge);
  const play = useGame(store, (s) => s.play);
  const [muted, setMutedState] = useState(isMuted());
  const [panel, setPanel] = useState<'levelup' | 'album' | null>(null);
  const sceneId = slot?.currentSceneId;
  const atHub = !!(cartridge && sceneId && cartridge.scenes[sceneId]?.isHubCheckpoint);
  const readyCount = slot ? heroesReadyToLevel(slot.party).length : 0;
  // Arriving at a safe hub with unspent levels opens the level-up screen by itself.
  useEffect(() => { if (atHub && readyCount > 0) setPanel('levelup'); }, [sceneId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => installAudioUnlock(), []);
  const assets = useMemo(() => createAssetResolver(cartridge ? assetUrlsFor(cartridge.manifest.id) : {}), [cartridge]);
  if (!slot || !cartridge) return null;
  const scene = cartridge.scenes[slot.currentSceneId];
  if (!scene) return null;
  const g = store.getState();
  const hero = slot.party.find((h) => h.id === slot.activeHeroId) ?? slot.party[0];
  const check = play.check;
  const choice = check ? scene.choices.find((c) => c.id === check.choiceId) : undefined;
  const checkHero = check ? slot.party.find((h) => h.id === check.heroId) ?? hero : hero;
  const preparing = check?.phase === 'prepare';

  return (
    <main className="adventure" data-testid="adventure">
      <div className="topbar">
        <button onClick={g.backToSelect} aria-label={t.backToMenu}>☰</button>
        <button onClick={() => { setMuted(!muted); setMutedState(!muted); }} aria-pressed={!muted}>{muted ? '🔇' : '🔊'} {t.sound}</button>
        {atHub && readyCount > 0 && <button className="primary pulse" onClick={() => setPanel('levelup')} data-testid="open-levelup">⭐ {t.levelUp}</button>}
        <button onClick={() => setPanel('album')} data-testid="open-album">📒 {slot.unlockedStickerIds.length}/{cartridge.stickers.length}</button>
        {play.notice === 'full' && <span className="token">{t.full}</span>}
      </div>
      {panel === 'levelup' && <LevelUpPanel cartridge={cartridge} slot={slot} onPick={g.levelUpHero} onClose={() => setPanel(null)} />}
      {panel === 'album' && <StickerAlbum cartridge={cartridge} slot={slot} onClose={() => setPanel(null)} />}
      <Stage
        cartridge={cartridge} scene={scene} slot={slot} play={play} assets={assets}
        assisting={check?.assists.map((a) => a.heroId) ?? []}
        canAssist={!!preparing} canSwitch={!check || preparing === true}
        onHotspot={g.tapHotspot} onSwitch={g.setActiveHero} onAssist={g.toggleAssist}
        onGiveItem={g.giveItemToActive} onUseItem={g.useItem}
      />
      {check && choice ? (
        <section className="scroll check-scroll">
          <CheckPanel
            cartridge={cartridge} hero={checkHero} choice={choice} session={check}
            onRoll={g.rollCheck} onCancel={g.cancelCheck} onFocus={g.toggleFocusBoost}
            onQuiz={g.answerQuizOption} onReroll={g.freeRerollCheck} onContinue={g.commitCheck}
          />
        </section>
      ) : (
        <StoryScroll
          cartridge={cartridge} scene={scene} slot={slot} outcome={play.outcome} hero={hero}
          pendingNext={!!play.pendingSceneId} locked={false}
          onChoose={(c) => g.chooseOption(c.id)} onNext={g.advance}
          onMenu={g.backToSelect} onRestart={() => g.beginScene(slot.lastHubSceneId)}
        />
      )}
    </main>
  );
}
