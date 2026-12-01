import { parsePack, type Pack } from '../game';
import starter from './starter.json';

/**
 * The packs the setup screen offers. A user pack is a file in the same format; loading one is
 * `parsePack(JSON.parse(text))` and adding the result here.
 */
export const packs: Pack[] = [parsePack(starter)];

export function findPack(id: string): Pack {
  const pack = packs.find((p) => p.id === id);
  if (!pack) throw new Error(`no song pack with id "${id}"`);
  return pack;
}
