import { describe, expect, it } from 'vitest';
import { lineValue } from '../src/bot.js';
import { evalDisplay } from '../src/evalbar.js';

describe('evalDisplay', () => {
  it('is half and labelled 0.0 when level', () => {
    expect(evalDisplay(0)).toEqual({ share: 0.5, label: '0.0', leader: 'w', text: '0.0, about equal.' });
  });

  it('gives White more of the bar for a White lead and less for a Black one', () => {
    const white = evalDisplay(120);
    expect(white.label).toBe('+1.2');
    expect(white.share).toBeCloseTo(0.609, 2);
    expect(white.text).toBe('+1.2, White is better.');
    const black = evalDisplay(-250);
    expect(black.label).toBe('-2.5');
    expect(black.share).toBeCloseTo(1 - evalDisplay(250).share, 6);
    expect(black.text).toBe('-2.5, Black is better.');
  });

  it('drops the decimal from 10 pawns up but keeps it in the full text', () => {
    expect(evalDisplay(994).label).toBe('+9.9');
    expect(evalDisplay(995)).toMatchObject({ label: '+10', text: '+10.0, White is better.' });
    expect(evalDisplay(1234)).toMatchObject({ label: '+12', text: '+12.3, White is better.' });
    expect(evalDisplay(-1250)).toMatchObject({ label: '-13', text: '-12.5, Black is better.' });
    expect(evalDisplay(-9900).label).toBe('-99');
  });

  it('never fills the bar without a mate', () => {
    expect(evalDisplay(5000).share).toBe(0.95);
    expect(evalDisplay(-5000).share).toBeCloseTo(0.05, 6);
  });

  it('fills the bar and shows M3 for a forced mate', () => {
    expect(evalDisplay(lineValue({ mate: 3 }))).toEqual({ share: 1, label: 'M3', leader: 'w', text: 'White mates in 3.' });
    expect(evalDisplay(-lineValue({ mate: 2 }))).toEqual({ share: 0, label: 'M2', leader: 'b', text: 'Black mates in 2.' });
    expect(evalDisplay(lineValue({ mate: -1 }))).toMatchObject({ share: 0, label: 'M1', leader: 'b' });
  });

  it('shows a finished checkmate', () => {
    expect(evalDisplay(lineValue({ mate: 0 }))).toMatchObject({ share: 0, label: '#', text: 'Checkmate. Black wins.' });
  });

  it('returns null without a score', () => {
    expect(evalDisplay(null)).toBeNull();
    expect(evalDisplay(undefined)).toBeNull();
  });
});
