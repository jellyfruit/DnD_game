import { useEffect, useMemo, useState } from 'react';
import { heroesReadyToLevel } from '../engine/adventure';
import { leaveKind } from '../engine/expeditionEngine';
import { boardById, flipCostOf, reachableCamps, toBoardState } from '../engine/mapEngine';
import { createAssetResolver } from '../engine/moduleLoader';
import { assetUrlsFor } from '../modules';
import type { GameStore } from '../store/gameStore';
import { useGame } from '../store/gameStore';
import { t } from '../ui-text/en';
import { LevelUpPanel, StickerAlbum } from './HubPanels';
import { ExpeditionSummaryPanel } from './ExpeditionSummaryPanel';
import { TileBoard } from './map/TileBoard';
import { RetreatModal } from './map/RetreatModal';
import { CheckPanel } from './stage/CheckPanel';
import { isMuted, setMuted } from './stage/sfx';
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
  const [retreatOpen, setRetreatOpen] = useState(false);
  const [fxBusy, setFxBusy] = useState(false);
  const summary = useGame(store, (s) => s.expeditionSummary);
  const selectedTileId = useGame(store, (s) => s.selectedTileId);
  const pathBanner = useGame(store, (s) => s.pathBanner);
  const travelingTo = useGame(store, (s) => s.travelingTo);
  const sceneId = slot?.currentSceneId;
  const atHub = !!(cartridge && sceneId && cartridge.scenes[sceneId]?.isHubCheckpoint);
  const readyCount = slot ? heroesReadyToLevel(slot.party).length : 0;
  // Arriving at a safe hub with unspent levels opens the level-up screen by itself.
  useEffect(() => { if (atHub && readyCount > 0) setPanel('levelup'); }, [sceneId]); // eslint-disable-line react-hooks/exhaustive-deps
  const assets = useMemo(() => createAssetResolver(cartridge ? assetUrlsFor(cartridge.manifest.id) : {}), [cartridge]);
  if (!slot || !cartridge) return null;
  const mods = slot.expedition ? slot.activeModifiers ?? [] : [];
  const scene = cartridge.scenes[slot.currentSceneId];
  if (!scene) return null;
  const g = store.getState();
  const board = slot.map && boardById(cartridge, slot.map.boardId);
  if (slot.view === 'map' && slot.map && board) {
    const spends = flipCostOf(board) > 0;
    const leaveMode = reachableCamps(board, slot.map).length > 0 ? 'camp' : spends ? 'retreat' : null;
    return (
      <main className="mapscreen" data-testid="adventure">
        <TileBoard
          boardState={toBoardState(board, slot.map)}
          party={slot.party}
          theme={cartridge.manifest.theme}
          stats={cartridge.manifest.stats}
          assets={assets}
          expeditionResource={spends ? { label: cartridge.manifest.theme.supplyLabel, iconKey: 'supply', current: slot.supply, max: slot.maxSupply } : undefined}
          selectedTileId={selectedTileId}
          pathBanner={pathBanner}
          pathEvents={cartridge.pathEvents}
          leaveMode={leaveMode}
          busy={!!travelingTo}
          onSelectTile={g.selectTile}
          onConfirmFlip={g.confirmFlip}
          onRequestCampOrRetreat={() => (leaveMode === 'retreat' ? setRetreatOpen(true) : g.goToCamp())}
          trailing={
            <>
              {mods.length > 0 && <span className="token mod-pill" title={mods.map((m) => `${m.title}: ${m.summary}`).join('\n')} data-testid="world-mods">🌗 {mods.map((m) => m.title).join(' · ')}</span>}
              <button onClick={() => setPanel('album')} data-testid="open-album">📒 {slot.unlockedStickerIds.length}/{cartridge.stickers.length}</button>
              <button onClick={g.backToSelect} aria-label={t.backToMenu}>☰</button>
            </>
          }
        />
        {panel === 'album' && <StickerAlbum cartridge={cartridge} slot={slot} onClose={() => setPanel(null)} />}
        {retreatOpen && <RetreatModal theme={cartridge.manifest.theme} mode={slot.expedition ? leaveKind(slot) : 'early'} onCancel={() => setRetreatOpen(false)} onConfirm={() => { setRetreatOpen(false); g.retreat(); }} />}
      </main>
    );
  }
  const hero = slot.party.find((h) => h.id === slot.activeHeroId) ?? slot.party[0];
  const summaryPanel = summary ? <ExpeditionSummaryPanel cartridge={cartridge} summary={summary} onAgain={() => g.startUncharted(slot.slotId)} onMenu={g.backToSelect} /> : null;
  const check = play.check;
  const choice = check ? scene.choices.find((c) => c.id === check.choiceId) : undefined;
  const checkHero = check ? slot.party.find((h) => h.id === check.heroId) ?? hero : hero;
  const preparing = check?.phase === 'prepare';

  return (
    <main className="adventure" data-testid="adventure">
      {summaryPanel}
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
        onGiveItem={g.giveItemToActive} onUseItem={g.useItem} onFxBusy={setFxBusy}
      />
      {check && choice ? (
        <section className="scroll check-scroll">
          <CheckPanel
            cartridge={cartridge} hero={checkHero} choice={choice} session={check} windedEffect={slot.expedition ? 'penalty' : 'disadvantage'}
            onRoll={g.rollCheck} onCancel={g.cancelCheck} onFocus={g.toggleFocusBoost}
            onQuiz={g.answerQuizOption} onReroll={g.freeRerollCheck} onContinue={g.commitCheck}
          />
        </section>
      ) : (
        <StoryScroll
          cartridge={cartridge} scene={scene} slot={slot} outcome={play.outcome} hero={hero}
          pendingNext={!!play.pendingSceneId} locked={fxBusy}
          onChoose={(c) => g.chooseOption(c.id)} onNext={g.advance}
          onMenu={g.backToSelect} onRestart={() => g.beginScene(slot.lastHubSceneId)}
        />
      )}
    </main>
  );
}
