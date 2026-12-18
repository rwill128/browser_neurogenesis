export const palette = [
  '#65f4cf',
  '#ff8d78',
  '#b398ff',
  '#ffd376',
  '#66c5ff',
  '#ff8ac1',
  '#bde978',
  '#85a5ff',
  '#f3a469',
  '#59e3ea',
  '#e493ff',
  '#92e9bc',
];

export const pigment = (id) => palette[id % palette.length];

// A form follows the inherited trait comparison at birth. It can be a
// short-lived variant. Survey evidence determines whether it gets a name.
export function formColorIndex(body) {
  return body.formColorIndex ?? (body.observation?.descent?.form ?? body.lineageRootId ?? body.id) % palette.length;
}
export const formColor = (body) => palette[formColorIndex(body)];
