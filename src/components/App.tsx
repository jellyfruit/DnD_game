import { t } from '../i18n/t';
import { ActionPanel } from './ActionPanel';
import { makeCtx } from './actions';
import { BootError } from './BootError';
import { DicePad } from './DicePad';
import { DiceToggle } from './DiceToggle';
import { EncounterStage } from './EncounterStage';
import { EndScreen } from './EndScreen';
import { LogDrawer } from './LogDrawer';
import { MapActions } from './MapActions';
import { MapBoard } from './MapBoard';
import { NewGameButton } from './NewGameButton';
import { PartyBar } from './PartyBar';
import { PlaytestTimer } from './PlaytestTimer';
import { RerollCard } from './RerollCard';
import { SetupScreen } from './SetupScreen';
import { useGame } from './useGame';
import { useRoller } from './useRoller';

export function App() {
  const { boot, state, avail, feed, notice, debug, act, newGame } = useGame();
  const roller = useRoller(state, act);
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
  const rolling = state.encounter?.pending?.playerId ?? state.rerollOffer?.playerId;
  const who = c.name(rolling ?? state.encounter?.queue[0] ?? state.players[state.turn.current]?.id);
  return (
    <div class="game">
      <PartyBar state={state} cart={cart} />
      <div class="toolbar">
        <DiceToggle mode={state.diceMode} avail={avail} act={act} />
        <NewGameButton onConfirm={newGame} />
        {timer}
      </div>
      {notice && (
        <p class="notice" role="alert">
          {notice}
        </p>
      )}
      <main class={`play ${encounter ? 'play-stage' : ''}`}>
        {state.phase === 'VICTORY' || state.phase === 'DEFEAT' ? (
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
      {roller.pad && (
        <DicePad pad={roller.pad} who={who} onPick={roller.pick} onCancel={roller.cancel} />
      )}
    </div>
  );
}
