// Parses outside HTML (email bodies, snippets) without attaching it to the main
// document (security audit A-03, design D-6).
//
// Assigning to `innerHTML` of an element created with `document.createElement`
// is not inert: the element belongs to the live document, so `<img src=x
// onerror=...>` loads and its handler runs with every Core command in reach.
// A <template> element's content belongs to a separate document with no
// browsing context: nothing loads, no handler fires, no script runs. Parsing
// uses the same fragment rules as `div.innerHTML`, so callers that walk or
// re-serialize the tree get the result they got before.

/** A <template> whose `content` holds `html` parsed inertly. */
export function parseInertHtml(html: string): HTMLTemplateElement {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
}

/** The visible text of `html`, parsed inertly. */
export function inertHtmlText(html: string): string {
  return parseInertHtml(html).content.textContent ?? "";
}
