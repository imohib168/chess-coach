import { describe, expect, it } from 'vitest';
import { Chess } from 'chess.js';
import { LEVELS } from '../src/bot.js';
import { BOT_PERSONAS, OPERA_GAME, SELF_PLAY, botPersona, gameFrames, startButtonText } from '../src/start.js';

describe('botPersona', () => {
  it('has a character for every level', () => {
    for (const level of LEVELS) {
      const persona = botPersona(level.id);
      expect(persona.name).toBeTruthy();
      expect(persona.style).toBeTruthy();
      expect(persona.avatar).toContain('<');
      expect(persona.label).toBe(level.label);
    }
    expect(Object.keys(BOT_PERSONAS).sort()).toEqual(LEVELS.map((l) => l.id).sort());
  });

  it('names each level and titles it with the rating', () => {
    expect(LEVELS.map((l) => botPersona(l.id).name)).toEqual(['Pip', 'Bram', 'Juno', 'Odile', 'Kestrel', 'The Engine']);
    expect(botPersona('400').title).toBe('Pip (~400)');
    expect(botPersona('full').title).toBe('The Engine (Full strength)');
  });

  it('falls back to the first level for an unknown or missing id', () => {
    expect(botPersona('nope').name).toBe('Pip');
    expect(botPersona(null).level).toBe('400');
  });
});

describe('startButtonText', () => {
  it('names the colour and the bot', () => {
    expect(startButtonText('w', '400')).toBe('Play as White vs Pip (~400)');
    expect(startButtonText('b', '1200')).toBe('Play as Black vs Kestrel (~1200)');
    expect(startButtonText('random', '400')).toBe('Play a random colour vs Pip (~400)');
    expect(startButtonText('w', 'full')).toBe('Play as White vs The Engine (Full strength)');
  });

  it('names the coached colour for self-play', () => {
    expect(startButtonText('w', SELF_PLAY)).toBe('Play both sides as White');
    expect(startButtonText('b', SELF_PLAY)).toBe('Play both sides as Black');
    expect(startButtonText('random', SELF_PLAY)).toBe('Play both sides, random colour');
  });
});

describe('OPERA_GAME', () => {
  it('is legal from the start and ends in checkmate on move 17', () => {
    const chess = new Chess();
    for (const san of OPERA_GAME) expect(chess.move(san).san).toBe(san);
    expect(OPERA_GAME).toHaveLength(33);
    expect(chess.isCheckmate()).toBe(true);
    expect(chess.moveNumber()).toBe(17);
  });

  it('gives one frame per ply with the last move and any check', () => {
    const frames = gameFrames(OPERA_GAME);
    expect(frames).toHaveLength(34);
    expect(frames[0].lastMove).toBeNull();
    expect(frames[0].board).toEqual(new Chess().board());
    expect(frames[1].lastMove).toEqual({ from: 'e2', to: 'e4' });
    expect(frames[33].lastMove).toEqual({ from: 'd1', to: 'd8' });
    expect(frames[33].check).toBe('e8');
    expect(frames[21].check).toBe('e8');
    expect(frames[2].check).toBeNull();
  });
});
