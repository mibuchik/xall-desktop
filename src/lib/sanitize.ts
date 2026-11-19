import { marked } from "marked";

marked.setOptions({
  gfm: true,
  breaks: true,
});

const ALLOWED_ELEMENTS = [
  "p",
  "br",
  "strong",
  "b",
  "em",
  "i",
  "u",
  "s",
  "del",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "a",
  "hr",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
  "span",
  "div",
];

const ALLOWED_ATTRIBUTES = ["href", "title", "class", "rel", "target"];

type DOMPurifyLike = {
  sanitize: (dirty: string, cfg: Record<string, unknown>) => string;
};

let domPurifyPromise: Promise<DOMPurifyLike> | null = null;

function loadDOMPurify(): Promise<DOMPurifyLike> {
  // Code-split so DOMPurify is only loaded when the native Sanitizer API is absent
  domPurifyPromise ??= import("dompurify").then((mod) => (mod.default ?? mod) as unknown as DOMPurifyLike);
  return domPurifyPromise;
}

export function renderMarkdownToRawHtml(markdown: string): string {
  const rendered = marked.parse(markdown || "", { async: false });
  return typeof rendered === "string" ? rendered : "";
}

type SetHtmlCapableElement = HTMLElement & {
  setHTML: (
    html: string,
    options?: { sanitizer?: { elements?: string[]; attributes?: string[] } },
  ) => void;
};

/**
 * Safely sanitize and insert HTML into an element.
 * Follows modern-web-guidance (sanitize-untrusted-html): prefers native Element.prototype.setHTML()
 * and lazily falls back to DOMPurify configured to match native Sanitizer behavior.
 */
export async function safeSetHTML(el: HTMLElement, rawHtml: string): Promise<void> {
  if ("setHTML" in Element.prototype) {
    (el as SetHtmlCapableElement).setHTML(rawHtml, {
      sanitizer: {
        elements: ALLOWED_ELEMENTS,
        attributes: ALLOWED_ATTRIBUTES,
      },
    });
  } else {
    const DOMPurify = await loadDOMPurify();
    el.innerHTML = DOMPurify.sanitize(rawHtml, {
      ALLOWED_TAGS: [...ALLOWED_ELEMENTS, "#text"],
      ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
      ALLOW_ARIA_ATTR: false,
      ALLOW_DATA_ATTR: false,
      KEEP_CONTENT: false,
    });
  }

  // Harden external links after sanitization
  for (const anchor of el.querySelectorAll("a[href]")) {
    const href = anchor.getAttribute("href") || "";
    if (!/^https?:\/\//i.test(href) && !href.startsWith("#")) {
      anchor.removeAttribute("href");
      continue;
    }
    anchor.setAttribute("target", "_blank");
    anchor.setAttribute("rel", "noopener noreferrer");
  }
}
