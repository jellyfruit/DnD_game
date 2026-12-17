import type { EffectData } from '../../cartridge/types';
import { numParam } from '../params';
import type { Params } from '../traits';

export const DEFAULT_AMOUNT = 4;

export const healEffects = (params: Params): EffectData[] => [
  { type: 'modifyHealth', amount: numParam(params, 'amount', DEFAULT_AMOUNT) },
];
