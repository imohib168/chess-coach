const URLS = import.meta.glob('./pieces/*.svg', { eager: true, query: '?url', import: 'default' });

export function pieceUrl({ color, type }) {
  return URLS[`./pieces/${color}${type.toUpperCase()}.svg`];
}
