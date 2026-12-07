import { readFileSync } from "node:fs";
import path from "node:path";
import { marked } from "marked";

/**
 * Legal documents live as plain Markdown in `legal/` so they can be read, diffed and handed
 * to a lawyer without touching React. This reads one at build time and converts it to HTML.
 * Only ever called from Server Components.
 *
 * The page around each one (components/LegalPage.tsx) is laid out like Chapter Room's own PDF
 * documents: a header line, the logo, the document's kind and title, a table of particulars, a
 * boxed notice, then "Section 1", "Section 2" and so on. Those parts are set here, beside the
 * file they belong to.
 */

export type Particular = [label: string, detail: string];

export const LEGAL_DOCS = {
  "privacy-policy": {
    title: "Privacy Policy",
    path: "/privacy",
    kind: "Policy",
    subtitle: "What Chapter Room collects, why, who can see it, and what you can do about it.",
    particulars: [
      ["Document", "Privacy Policy"],
      ["Company", "Chapter Room LLC, a Wisconsin limited liability company"],
      ["Covers", "The Chapter Room app for iPhone and Android, the officer web portal, and joinchapterroom.com"],
      ["Questions", "support@joinchapterroom.com"],
      ["Address", "201 W Lakelawn Pl, Madison, WI 53703"],
    ] as Particular[],
    notice:
      "We do not sell personal information, we do not run advertising or ad tracking, and we never sell or share location. Your chapter sees what its roles allow (Section 5). Section 3 sets out exactly what is logged in Medium and Max spaces, and what is kept when you check in.",
  },
  "terms-of-service": {
    title: "Terms of Service",
    path: "/terms",
    kind: "Agreement",
    subtitle: "The contract between you and Chapter Room LLC for the app, the web portal and the website.",
    particulars: [
      ["Document", "Terms of Service"],
      ["Between", "You and Chapter Room LLC, a Wisconsin limited liability company"],
      ["Covers", "The Chapter Room app for iPhone and Android, the officer web portal, and joinchapterroom.com"],
      ["Governing law", "Wisconsin, with disputes heard in Dane County (Section 14)"],
      ["Contact", "support@joinchapterroom.com"],
    ] as Particular[],
    notice:
      "These terms include a limitation of liability (Section 13) and require disputes to be brought in Dane County, Wisconsin (Section 14). You must be 18 or older to have an account (Section 2). Payments are processed by Stripe, and what you buy is sold by your chapter (Section 8).",
  },
} as const;

export type LegalSlug = keyof typeof LEGAL_DOCS;

export type LegalDoc = {
  slug: LegalSlug;
  title: string;
  /** The "Last updated" line, without the label, as written ("December 5, 2026"). */
  updated: string | null;
  html: string;
};

export function readLegalDoc(slug: LegalSlug): LegalDoc {
  const source = readFileSync(path.join(process.cwd(), "legal", `${slug}.md`), "utf8");

  const title = source.match(/^#\s+(.+)$/m)?.[1]?.trim() ?? LEGAL_DOCS[slug].title;
  const updated = source.match(/^\*\*Last updated:\s*(.+?)\*\*$/m)?.[1]?.trim() ?? null;

  // The H1 and date line are rendered by the page header, not the body.
  const body = source.replace(/^#\s+.+$/m, "").replace(/^\*\*Last updated:.+$/m, "").trim();

  // Author-controlled Markdown from this repo; nothing user-supplied reaches it.
  const html = marked.parse(body, { gfm: true, async: false }) as string;

  return { slug, title, updated, html };
}

/** "December 5, 2026" → "5 December 2026", as the company's documents write dates. */
export function documentDate(us: string | null) {
  const m = us?.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})$/);
  return m ? `${m[2]} ${m[1]} ${m[3]}` : us;
}
