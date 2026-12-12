import { createRegistry, discoverCartridges } from '../src/modules';
import type { RawCartridgeFiles } from '../src/engine/moduleLoader';
import type { StoryCartridge } from '../src/types/engine';

export function demoRaw(): RawCartridgeFiles {
  return structuredClone(discoverCartridges()['demo-trial']);
}

export function demoCartridge(): StoryCartridge {
  const c = createRegistry().get('demo-trial');
  if (!c) throw new Error('demo-trial failed to load');
  return c;
}

export function stageCartridge(): StoryCartridge {
  const c = createRegistry().get('stage-trial');
  if (!c) throw new Error('stage-trial failed to load');
  return c;
}

export function starbellCartridge(): StoryCartridge {
  const c = createRegistry().get('fantasy-starbell');
  if (!c) throw new Error('fantasy-starbell failed to load');
  return c;
}
