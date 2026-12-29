/** Marks text that is already HTML. Only `html` and `raw` create it. */
export class Html {
  constructor(private readonly value: string) {}
  toString() {
    return this.value;
  }
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (char) => ENTITIES[char]);

type Value = Html | string | number | null | undefined | false | Value[];
const render = (value: Value): string => {
  if (value === null || value === undefined || value === false) return '';
  if (Array.isArray(value)) return value.map(render).join('');
  return value instanceof Html ? value.toString() : escapeHtml(String(value));
};

/** Template tag for e-mails and printed documents. Every value is escaped unless it is itself `html`. */
export const html = (strings: TemplateStringsArray, ...values: Value[]) =>
  new Html(strings.reduce((all, part, index) => all + render(values[index - 1]) + part));

/** Trusted markup from our own code, such as a generated SVG. Never pass user input. */
export const raw = (value: string) => new Html(value);
