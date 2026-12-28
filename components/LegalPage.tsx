import localFont from "next/font/local";
import Link from "next/link";
import SiteFooter from "@/components/sections/SiteFooter";
import FontPreload from "@/components/site/FontPreload";
import Nav from "@/components/site/Nav";
import PrintButton from "@/components/PrintButton";
import { DOC_PAGES } from "@/components/DocShell";
import { documentDate, LEGAL_DOCS, readLegalDoc, type LegalSlug } from "@/lib/legal";

// The company's documents are set in Latin Modern Roman (the typeface of its PDF contracts, role
// specs and release notes), self-hosted here. Latin Modern is free under the GUST Font License.
const latinModern = localFont({
  src: [
    { path: "../app/fonts/LMRoman-10-regular.woff2", weight: "400", style: "normal" },
    { path: "../app/fonts/LMRoman-10-italic.woff2", weight: "400", style: "italic" },
    { path: "../app/fonts/LMRoman-10-bold.woff2", weight: "700", style: "normal" },
  ],
  display: "swap",
  variable: "--font-lm",
  fallback: ["Georgia", "Times New Roman", "serif"],
});
const latinModernTitle = localFont({
  src: [{ path: "../app/fonts/LMRoman-12-regular.woff2", weight: "400", style: "normal" }],
  display: "swap",
  variable: "--font-lm-title",
  fallback: ["Georgia", "Times New Roman", "serif"],
});

const slugify = (text: string) =>
  text
    .replace(/<[^>]+>/g, "")
    .toLowerCase()
    .replace(/&[a-z#0-9]+;/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

const decode = (text: string) =>
  text
    .replace(/&#39;/g, "’")
    .replace(/&quot;/g, "\"")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");

/**
 * Lays the converted Markdown out as the company documents do: "## 3. Information we collect"
 * becomes "Section 3   Information we collect" with an anchor, each "###" under it is numbered
 * 3.1, 3.2 and so on, and every table gets a wrapper that can scroll sideways on a phone.
 */
function asDocument(html: string) {
  const sections: { id: string; n: string; label: string }[] = [];
  let current = "";
  let sub = 0;
  const out = html
    .replace(/<h([23])>(.*?)<\/h\1>/g, (_, level: string, inner: string) => {
      if (level === "2") {
        const id = slugify(inner);
        const m = inner.match(/^(\d+)\.\s*(.*)$/);
        current = m?.[1] ?? "";
        sub = 0;
        const label = m?.[2] ?? inner;
        sections.push({ id, n: current, label: decode(label.replace(/<[^>]+>/g, "")) });
        return `<h2 id="${id}"><span class="cr-lg-num">Section ${current}</span><span>${label}</span></h2>`;
      }
      sub += 1;
      const n = current ? `${current}.${sub}` : `${sub}`;
      return `<h3 id="${slugify(`${n} ${inner}`)}"><span class="cr-lg-num">${n}</span><span>${inner}</span></h3>`;
    })
    .replace(/<table>/g, '<div class="cr-lg-table"><table>')
    .replace(/<\/table>/g, "</table></div>");
  return { html: out, sections };
}

/** A legal document (legal/*.md), laid out like Chapter Room’s PDF documents, on a page of its own. */
export default function LegalPage({ slug }: { slug: LegalSlug }) {
  const meta = LEGAL_DOCS[slug];
  const doc = readLegalDoc(slug);
  const { html, sections } = asDocument(doc.html);
  const date = documentDate(doc.updated);
  const particulars = date ? [...meta.particulars.slice(0, 3), ["Last updated", date] as const, ...meta.particulars.slice(3)] : meta.particulars;

  return (
    <div className={`cr-site cr-legal ${latinModern.variable} ${latinModernTitle.variable}`}>
      {/* The policy pills and Print above the paper: when their font landed late they wrapped
          differently and the whole paper jumped (on a phone, most of the screen shifted). */}
      <FontPreload faces={["commissioner-600"]} />
      <Nav base="/" />
      <main>
        <section className="cr-lg-desk cr-g-ivory">
          <nav aria-label="Policies and support" className="cr-lg-tools">
            <div className="cr-lg-pills">
              {DOC_PAGES.map((d) => (
                <Link key={d.path} href={d.path} aria-current={d.path === meta.path ? "page" : undefined}>
                  {d.label}
                </Link>
              ))}
            </div>
            <PrintButton />
          </nav>

          <article className="cr-paper" aria-labelledby="cr-lg-title">
            <header className="cr-paper-run">
              <span>Chapter Room LLC</span>
              <span>
                {doc.title}
                {date ? `, ${date}` : ""}
              </span>
            </header>

            <div className="cr-paper-title">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/kit/lockup-emerald.png" alt="Chapter Room logo" width={900} height={148} />
              <hr />
              <p className="cr-paper-kind">{meta.kind}</p>
              <h1 id="cr-lg-title">{doc.title}</h1>
              <p className="cr-paper-subtitle">{meta.subtitle}</p>
            </div>

            <div className="cr-lg-table cr-lg-particulars">
              <table>
                <thead>
                  <tr>
                    <th>Particular</th>
                    <th>Detail</th>
                  </tr>
                </thead>
                <tbody>
                  {particulars.map(([k, v]) => (
                    <tr key={k}>
                      <td>{k}</td>
                      <td>{v.includes("@") ? <a href={`mailto:${v}`}>{v}</a> : v}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="cr-paper-notice">
              <b>Notice.</b> {meta.notice}
            </p>

            {sections.length > 2 && (
              <nav className="cr-paper-contents" aria-label="Contents">
                <p className="cr-paper-contents-title">Contents</p>
                <ol>
                  {sections.map((s) => (
                    <li key={s.id}>
                      <a href={`#${s.id}`}>
                        <span>Section {s.n}</span>
                        {s.label}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            )}

            <div
              className="cr-paper-body"
              // Author-controlled Markdown from `legal/`, converted at build time. No user input.
              dangerouslySetInnerHTML={{ __html: html }}
            />

            <footer className="cr-paper-foot">
              <span>Chapter Room LLC · 201 W Lakelawn Pl, Madison, WI 53703</span>
              <span>joinchapterroom.com{meta.path}</span>
            </footer>
          </article>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
