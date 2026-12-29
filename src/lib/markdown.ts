import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';

marked.setOptions({
  gfm: true,
  breaks: true,
});

const SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'b',
    'strong',
    'i',
    'em',
    'u',
    's',
    'del',
    'strike',
    'p',
    'br',
    'hr',
    'blockquote',
    'h1',
    'h2',
    'h3',
    'h4',
    'h5',
    'h6',
    'ul',
    'ol',
    'li',
    'code',
    'pre',
    'a',
    'img',
    'table',
    'thead',
    'tbody',
    'tr',
    'th',
    'td',
    'span',
  ],
  allowedAttributes: {
    a: ['href', 'title', 'target', 'rel'],
    img: ['src', 'alt', 'title', 'width', 'height', 'class'],
    '*': ['class'],
  },
  allowedSchemes: ['http', 'https', 'mailto'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};

/**
 * Robust, XSS-sanitized markdown renderer that handles:
 * - Standard markdown: **bold**, *italic*
 * - Double-click / space tolerance: ** bold ** or **bold ** -> rendered properly!
 * - Raw HTML tags: <b>bold</b>, <i>italic</i>, <u>underline</u>
 * - Headings, bullet lists, quotes
 * - sanitize-html sanitization preventing stored XSS injection (no jsdom dependency)
 */
export function renderMarkdown(content: string): string {
  if (!content || !content.trim()) return '';

  // Normalize spaces inside ** and * so selections with trailing spaces render 100% reliably
  const normalized = content
    .replace(/\*\*\s*([^\*\n]+?)\s*\*\*/g, '<b>$1</b>')
    .replace(/__\s*([^_\n]+?)\s*__/g, '<b>$1</b>')
    .replace(/(?<!\*)\*\s*([^\*\n]+?)\s*\*(?!\*)/g, '<i>$1</i>')
    .replace(/(?<!_)_\s*([^_\n]+?)\s*_(?!_)/g, '<i>$1</i>');

  const rawHtml = marked.parse(normalized, { gfm: true, breaks: true }) as string;

  // Sanitize raw HTML against stored XSS attacks
  return sanitizeHtml(rawHtml, SANITIZE_OPTIONS);
}

/**
 * Strips Markdown and HTML tags to produce clean plain text for SEO metadata and JSON-LD.
 */
export function stripMarkdown(content: string): string {
  if (!content) return '';
  return content
    .replace(/<[^>]+>/g, ' ')
    .replace(/[#*_~`>\[\]()]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
