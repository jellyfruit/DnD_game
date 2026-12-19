import { useEffect, useMemo } from 'preact/hooks';
import { levelUpWaits } from '../engine/systems/level';
import { isRoomMode } from '../engine/systems/room/cells';
import { t } from '../i18n/t';
import { makeCtx } from './actions';
import { play, setMuted, unlock } from './audio/sfx';
import { useMusic } from './audio/useMusic';
import { BeatCard } from './BeatCard';
import { BootError } from './BootError';
import { toBeats } from './beats';
import { CampStage, CampTray } from './CampStage';
import { DicePad } from './DicePad';
import { DiceSpinner } from './DiceSpinner';
import { EncounterStage, FightTray } from './EncounterStage';
import { EndScreen } from './EndScreen';
import { ExploreTray } from './ExploreTray';
import { FeedView } from './FeedView';
import { LevelUpCard } from './LevelUpCard';
import { LogDrawer } from './LogDrawer';
import { describe, rollOf } from './logText';
import { MapBoard } from './MapBoard';
import { fightIntro } from './MonsterCard';
import { PartyBar } from './PartyBar';
import { PlaytestTimer } from './PlaytestTimer';
import { AUTOPLAY_KEY, MUSIC_KEY, SOUND_KEY, useDicePref, useFlag } from './prefs';
import { RerollCard } from './RerollCard';
import { RoomBoard } from './RoomBoard';
import { RoomStage } from './RoomStage';
import { SetupScreen } from './SetupScreen';
import { storyEvents, storyOf } from './story';
import { Toolbar } from './Toolbar';
import { TurnSplash } from './TurnSplash';
import { statLabels } from './text';
import { useBeats } from './useBeats';
import { useGame } from './useGame';
import { useRoller } from './useRoller';
import { useSplash } from './useSplash';
import { useZoom } from './useZoom';
import { zoomVars } from './zoom';

export function App() {
  const { boot, state, avail, feed, notice, debug, act, newGame } = useGame();
  const roller = useRoller(state, act);
  const [autoplay, toggleAutoplay] = useFlag(AUTOPLAY_KEY, false);
  const [sound, toggleSound] = useFlag(SOUND_KEY, true);
  const [music, toggleMusic] = useFlag(MUSIC_KEY, true);
  const [dice, setDice] = useDicePref();
  const cartridge = boot.status === 'ready' ? boot.cart : null;
  const beats = useMemo(
    () => (cartridge && state ? toBeats(feed, makeCtx(cartridge, state)) : []),
    [feed],
  );
  const steps = useBeats(feed, beats);
  const { splash, dismiss } = useSplash(feed, state, !steps.done);
  const [zoom, endZoom] = useZoom(state?.encounter?.cell ?? null);
  useEffect(() => setMuted(!sound), [sound]);
  useMusic(state, cartridge, steps.done, music);
  useEffect(() => {
    if (feed.some((e) => e.type === 'tilePlaced')) play('reveal');
  }, [feed]);
  // Spin and real dice both run the engine in manual mode; digital stays for tests and bots.
  const canSwitch = avail.some((a) => a.type === 'setDiceMode' && a.enabled);
  useEffect(() => {
    if (state?.diceMode === 'digital' && canSwitch) act({ type: 'setDiceMode', mode: 'manual' });
  }, [state?.diceMode, canSwitch, act]);
  useEffect(() => {
    document.addEventListener('pointerdown', unlock);
    document.addEventListener('keydown', unlock);
    return () => {
      document.removeEventListener('pointerdown', unlock);
      document.removeEventListener('keydown', unlock);
    };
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
        <SetupScreen
          cart={cart}
          state={state}
          avail={avail}
          act={act}
          dice={dice}
          onDice={setDice}
        />
      </>
    );
  }
  const encounter = state.phase === 'ENCOUNTER';
  const intro = encounter ? fightIntro(cart, state) : null;
  const splashPlayer = splash ? state.players.find((p) => p.id === splash.playerId) : undefined;
  const rolling = state.encounter?.pending?.playerId ?? state.rerollOffer?.playerId;
  const rollerId = rolling ?? state.encounter?.queue[0] ?? state.players[state.turn.current]?.id;
  const who = c.name(rollerId);
  const rollerColor = state.players.find((p) => p.id === rollerId)?.color ?? '#ffffff';
  const ended = state.phase === 'VICTORY' || state.phase === 'DEFEAT';
  // Stage area: one thing at a time. Tray: the buttons for it, if they are not on a card.
  // A beat card sits over the stage (D3), so the party and the tray stay put; the zoom waits for it.
  const stageZoom = steps.beat ? null : zoom;
  const stage = ended ? (
    <EndScreen cart={cart} state={state} onNew={newGame} />
  ) : state.rerollOffer ? (
    <RerollCard state={state} avail={avail} c={c} onRun={roller.run} />
  ) : levelUpWaits(state) ? (
    <LevelUpCard state={state} avail={avail} c={c} onRun={roller.run} />
  ) : isRoomMode(cart) ? (
    <RoomStage
      cart={cart}
      state={state}
      avail={avail}
      c={c}
      onRun={roller.run}
      waiting={!!steps.beat}
      feed={feed}
    />
  ) : state.phase === 'CAMP' ? (
    <CampStage cart={cart} state={state} />
  ) : encounter ? (
    <EncounterStage
      cart={cart}
      state={state}
      c={c}
      zoom={stageZoom}
      onZoomEnd={endZoom}
      onRun={roller.run}
      waiting={!!steps.beat}
    />
  ) : (
    <div
      class={`map-zoom ${stageZoom?.dir === 'out' ? 'zoom-out' : ''}`}
      style={zoomVars(stageZoom, cart)}
      onAnimationEnd={(e) => {
        if (e.animationName === 'zoom-out') endZoom();
      }}
    >
      {isRoomMode(cart) ? (
        <RoomBoard cart={cart} state={state} avail={avail} onRun={roller.run} />
      ) : (
        <MapBoard cart={cart} state={state} avail={avail} onRun={roller.run} />
      )}
    </div>
  );
  const tray =
    ended || state.rerollOffer || levelUpWaits(state) ? null : state.phase === 'CAMP' ? (
      <CampTray state={state} avail={avail} c={c} onRun={roller.run} />
    ) : encounter ? (
      <FightTray state={state} avail={avail} c={c} onRun={roller.run} />
    ) : (
      <ExploreTray state={state} avail={avail} c={c} onRun={roller.run} />
    );
  return (
    <div class={`game ${encounter ? 'game-fight' : ''}`}>
      <div class="area-header">
        <Toolbar
          dice={dice}
          onDice={setDice}
          onNew={newGame}
          autoplay={autoplay}
          onAutoplay={toggleAutoplay}
          sound={sound}
          onSound={toggleSound}
          music={music}
          onMusic={toggleMusic}
          extra={timer}
        />
        {notice && (
          <p class="notice" role="alert">
            {notice}
          </p>
        )}
      </div>
      <PartyBar state={state} cart={cart} />
      <main class="area-stage" inert={!!steps.beat}>
        {stage}
      </main>
      {steps.beat && (
        <div class="area-over">
          <section class="stage">
            <BeatCard key={steps.index} beat={steps.beat} autoplay={autoplay} onNext={steps.next} />
          </section>
        </div>
      )}
      <section class="area-story">
        <FeedView
          story={storyOf(
            storyEvents(
              state.log,
              state.seq,
              steps.beat ? steps.beat.from : Number.POSITIVE_INFINITY,
            ),
            (ev) => ({
              roll: rollOf(ev, c),
              text: ev.type === 'turnStarted' ? null : describe(ev, c),
            }),
          )}
          intro={intro}
          stats={statLabels(cart)}
        />
        <LogDrawer state={state} c={c} />
      </section>
      {tray && (
        <div class={`area-tray ${steps.beat ? 'tray-wait' : ''}`} inert={!!steps.beat}>
          {tray}
        </div>
      )}
      {roller.pad &&
        steps.done &&
        (dice === 'spin' ? (
          <DiceSpinner
            key={roller.pad.rolls.length}
            pad={roller.pad}
            who={who}
            color={rollerColor}
            onPick={roller.pick}
            onCancel={roller.cancel}
          />
        ) : (
          <DicePad pad={roller.pad} who={who} onPick={roller.pick} onCancel={roller.cancel} />
        ))}
      {splash && splashPlayer && (
        <TurnSplash player={splashPlayer} round={splash.round} onDismiss={dismiss} />
      )}
    </div>
  );
}
