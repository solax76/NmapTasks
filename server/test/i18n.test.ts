import { describe, expect, it } from 'vitest';
import { en } from '../src/i18n/en.js';
import { it as itDict } from '../src/i18n/it.js';
import { langFromHeaders, readStored, storeMsg, t } from '../src/i18n/index.js';
import { validateTargets, ValidationError } from '../src/nmap/validate.js';

describe('i18n', () => {
  it('the Italian dictionary has all the keys, with the same placeholders', () => {
    for (const k of Object.keys(en) as (keyof typeof en)[]) {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      expect(itDict[k], k).toBeTruthy();
      expect(ph(itDict[k]), k).toBe(ph(en[k]));
    }
  });

  it('interpolates parameters and nested keys', () => {
    expect(t('en', 'v.targetsEmpty', { field: '@field.exclude' })).toBe('Exclusions: no address specified');
    expect(t('it', 'v.targetsEmpty', { field: '@field.exclude' })).toBe('Esclusioni: nessun indirizzo indicato');
  });

  it('picks the language from the headers, English by default', () => {
    expect(langFromHeaders('it')).toBe('it');
    expect(langFromHeaders(undefined, 'it-IT,it;q=0.9,en;q=0.8')).toBe('it');
    expect(langFromHeaders('de', 'fr-FR')).toBe('en');
    expect(langFromHeaders()).toBe('en');
  });

  it('translates messages stored in the DB when read', () => {
    const s = storeMsg('run.exitCode', { code: '1' });
    expect(readStored('en', s)).toBe('nmap exited with code 1');
    expect(readStored('it', s)).toBe('nmap terminato con codice 1');
    expect(readStored('it', 'raw nmap output')).toBe('raw nmap output');
  });

  it('validation errors carry key and parameters', () => {
    try {
      validateTargets('10.0.0.0/8', 16);
      expect.fail();
    } catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).key).toBe('v.networkTooLarge');
      expect((e as ValidationError).message).toBe('Network too large: 10.0.0.0/8 (minimum allowed prefix /16)');
    }
  });
});
