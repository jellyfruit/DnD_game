import { useEffect, useMemo } from 'preact/hooks';
import { t } from '../i18n/t';
import { ActionPanel } from './ActionPanel';
import { makeCtx } from './actions';
import { BeatCard } from './BeatCard';
import { BootError } from './BootError';
import { toBeats } from './beats';
import { DicePad } from './DicePad';
import { EncounterStage } from './EncounterStage';
import { EndScreen } from './EndScreen';
import { FeedView } from './FeedView';
import { LogDrawer } from './LogDrawer';
import { MapActions } from './MapActions';
import { MapBoard } from './MapBoard';
import { PartyBar } from './PartyBar';
import { PlaytestTimer } from './PlaytestTimer';
import { AUTOPLAY_KEY, SOUND_KEY, useFlag } from './prefs';
import { RerollCard } from './RerollCard';
import { SetupScreen } from './SetupScreen';
import { setMuted, unlock } from './sfx';
import { Toolbar } from './Toolbar';
import { TurnSplash } from './TurnSplash';
import { useBeats } from './useBeats';
import { useGame } from './useGame';
import { useRoller } from './useRoller';
import { useSplash } from './useSplash';

export function App() {
  const { boot, state, avail, feed, notice, debug, act, newGame } = useGame();
  const roller = useRoller(state, act);
  const [autoplay, toggleAutoplay] = useFlag(AUTOPLAY_KEY, false);
  const [sound, toggleSound] = useFlag(SOUND_KEY, true);
  const cartridge = boot.status === 'ready' ? boot.cart : null;
  const beats = useMemo(
    () => (cartridge && state ? toBeats(feed, makeCtx(cartridge, state)) : []),
    [feed],
  );
  const steps = useBeats(feed, beats);
  const { splash, dismiss } = useSplash(feed, state, !steps.done);
  useEffect(() => setMuted(!sound), [sound]);
  useEffect(() => {
    document.addEventListener('pointerdown', unlock);
    return () => document.removeEventListener('pointerdown', unlock);
  }, []);
  if (boot.status === 'loading' || !state) {
    return boot.status === 'error' ? (
      <BootError errors={boot.errors} />
    ) : (
      <main class="boot">
        <p>{t('boot.loading')}</p>
      </main>
    );
  }
  if (boot.status === 'error') return <BootError errors={boot.errors} />;
  const cart = boot.cart;
  const c = makeCtx(cart, state);
  const timer = debug ? <PlaytestTimer feed={feed} /> : null;
  if (state.phase === 'PARTY_SETUP') {
    return (
      <>
        {timer}
        <SetupScreen cart={cart} state={state} avail={avail} act={act} />
      </>
    );
  }
  const encounter = state.phase === 'ENCOUNTER';
  const splashPlayer = splash ? state.players.find((p) => p.id === splash.playerId) : undefined;
  const rolling = state.encounter?.pending?.playerId ?? state.rerollOffer?.playerId;
  const who = c.name(rolling ?? state.encounter?.queue[0] ?? state.players[state.turn.current]?.id);
  return (
    <div class="game">
      <PartyBar state={state} cart={cart} />
      <Toolbar
        mode={state.diceMode}
        avail={avail}
        act={act}
        onNew={newGame}
        autoplay={autoplay}
        onAutoplay={toggleAutoplay}
        sound={sound}
        onSound={toggleSound}
        extra={timer}
      />
      {notice && (
        <p class="notice" role="alert">
          {notice}
        </p>
      )}
      <main class={`play ${encounter || steps.beat ? 'play-stage' : ''}`}>
        {steps.beat ? (
          <section class="stage">
            <BeatCard key={steps.index} beat={steps.beat} autoplay={autoplay} onNext={steps.next} />
            <FeedView feed={feed.slice(0, steps.beat.from)} c={c} />
          </section>
        ) : state.phase === 'VICTORY' || state.phase === 'DEFEAT' ? (
          <EndScreen cart={cart} state={state} onNew={newGame} />
        ) : state.rerollOffer ? (
          <RerollCard state={state} avail={avail} c={c} onRun={roller.run} />
        ) : encounter ? (
          <EncounterStage
            cart={cart}
            state={state}
            avail={avail}
            feed={feed}
            c={c}
            onRun={roller.run}
          />
        ) : (
          <>
            <MapBoard cart={cart} state={state} avail={avail} onRun={roller.run} />
            <div class="side">
              <MapActions state={state} avail={avail} c={c} onRun={roller.run} />
              {state.phase === 'EXPLORE' && (
                <ActionPanel state={state} avail={avail} c={c} onRun={roller.run} />
              )}
            </div>
          </>
        )}
      </main>
      <LogDrawer state={state} c={c} />
      {roller.pad && steps.done && (
        <DicePad pad={roller.pad} who={who} onPick={roller.pick} onCancel={roller.cancel} />
      )}
      {splash && splashPlayer && (
        <TurnSplash player={splashPlayer} round={splash.round} onDismiss={dismiss} />
      )}
    </div>
  );
}
