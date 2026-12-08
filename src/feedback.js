// Shared by the feedback dialog and the Worker that stores the answers, so both accept the same values.
export const QUESTIONS = [
  { id: 'helpful', text: 'How helpful is the coach?', options: ['A lot', 'A little', 'Not really'] },
  { id: 'helps', text: 'What helps you most?', many: true, options: ['Explanations', 'Move verdicts', 'Blunder warning', 'Game review', 'Find a better move', 'Opening names'] },
  { id: 'confusing', text: 'Anything confusing?', many: true, options: ['No', 'Words too hard', 'Too much text', "Didn't know where to click", 'Something broke'] },
  { id: 'bots', text: 'The bots feel', options: ['Too easy', 'About right', 'Too hard'] },
  { id: 'level', text: 'Your level', options: ['New', 'Under 600', '600 to 1000', '1000 to 1400', '1400+'] },
  { id: 'recommend', text: 'Would you tell a friend?', options: ['Yes', 'Maybe', 'No'] },
];

export const NOTE_MAX = 300;
export const BODY_MAX = 2048;
const VERSION = /^[0-9A-Za-z.+-]{1,20}$/;

// Returns { value } with only the given answers, or { error } for anything not on the form.
export function validateFeedback(body) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return { error: 'Expected a JSON object.' };
  const value = {};
  for (const [key, answer] of Object.entries(body)) {
    const question = QUESTIONS.find((q) => q.id === key);
    if (question?.many) {
      if (!Array.isArray(answer) || !answer.length || new Set(answer).size !== answer.length || !answer.every((a) => question.options.includes(a))) return { error: `Invalid answer for ${key}.` };
      value[key] = answer;
    } else if (question) {
      if (!question.options.includes(answer)) return { error: `Invalid answer for ${key}.` };
      value[key] = answer;
    } else if (key === 'note') {
      if (typeof answer !== 'string') return { error: 'Invalid note.' };
      const note = answer.trim();
      if (note.length > NOTE_MAX) return { error: 'The note is too long.' };
      if (note) value.note = note;
    } else if (key === 'version') {
      if (typeof answer !== 'string' || !VERSION.test(answer)) return { error: 'Invalid version.' };
      value.version = answer;
    } else {
      return { error: `Unknown field ${key}.` };
    }
  }
  if (!QUESTIONS.some((q) => q.id in value) && !value.note) return { error: 'No answers given.' };
  return { value };
}
