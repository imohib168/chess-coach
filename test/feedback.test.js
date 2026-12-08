import { describe, expect, it } from 'vitest';
import { NOTE_MAX, QUESTIONS, validateFeedback } from '../src/feedback.js';

describe('validateFeedback', () => {
  it('accepts any subset of the offered answers', () => {
    const body = { helpful: 'A lot', helps: ['Explanations', 'Game review'], confusing: ['No'], bots: 'About right', level: '600 to 1000', recommend: 'Maybe', note: '  Nice app  ', version: '0.1.0' };
    expect(validateFeedback(body)).toEqual({ value: { ...body, note: 'Nice app' } });
    expect(validateFeedback({ bots: 'Too hard' })).toEqual({ value: { bots: 'Too hard' } });
    expect(validateFeedback({ note: 'Only a note' })).toEqual({ value: { note: 'Only a note' } });
  });

  it('offers every option the dialog shows', () => {
    expect(QUESTIONS.map((q) => q.id)).toEqual(['helpful', 'helps', 'confusing', 'bots', 'level', 'recommend']);
    for (const q of QUESTIONS) for (const option of q.options) expect(validateFeedback({ [q.id]: q.many ? [option] : option }).value).toBeTruthy();
  });

  it('rejects unknown keys and values', () => {
    expect(validateFeedback({ email: 'a@b.c', bots: 'Too easy' }).error).toBeTruthy();
    expect(validateFeedback({ bots: 'Way too easy' }).error).toBeTruthy();
    expect(validateFeedback({ helps: ['Explanations', 'Ads'] }).error).toBeTruthy();
    expect(validateFeedback({ helps: 'Explanations' }).error).toBeTruthy();
    expect(validateFeedback({ helps: ['Explanations', 'Explanations'] }).error).toBeTruthy();
    expect(validateFeedback({ helps: [] }).error).toBeTruthy();
    expect(validateFeedback({ helpful: ['A lot'] }).error).toBeTruthy();
    expect(validateFeedback({ bots: 'Too easy', version: '<script>' }).error).toBeTruthy();
    expect(validateFeedback({ __proto__: { bots: 'Too easy' } }).error).toBeTruthy();
  });

  it('rejects a body with no answers or of the wrong type', () => {
    for (const body of [null, 'text', 42, [], {}, { note: '   ' }, { version: '1.0.0' }]) expect(validateFeedback(body).error).toBeTruthy();
  });

  it('limits the note to 300 characters after trimming', () => {
    expect(validateFeedback({ note: ` ${'a'.repeat(NOTE_MAX)} ` }).value.note).toHaveLength(NOTE_MAX);
    expect(validateFeedback({ note: 'a'.repeat(NOTE_MAX + 1) }).error).toBeTruthy();
    expect(validateFeedback({ note: 12 }).error).toBeTruthy();
  });
});
