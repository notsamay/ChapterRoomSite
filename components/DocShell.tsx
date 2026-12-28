import Link from "next/link";
import type { ReactNode } from "react";
import SiteFooter from "@/components/sections/SiteFooter";
import FontPreload from "@/components/site/FontPreload";
import Nav from "@/components/site/Nav";

/** The pages the App Store asks for, linked from each other's headers. */
export const DOC_PAGES = [
  { path: "/privacy", label: "Privacy policy" },
  { path: "/terms", label: "Terms of service" },
  { path: "/support", label: "Support" },
] as const;

/**
 * A page in the site's style that isn't the home page (Support): the floating nav, a header on the
 * brand kit's green ground with an eyebrow and a lowercase title, then the page on the ivory ground.
 * Terms and Privacy have their own layout, like the company's PDF documents (LegalPage.tsx).
 */
export default function DocShell({
  path,
  eyebrow,
  title,
  lead,
  meta,
  children,
}: {
  path: (typeof DOC_PAGES)[number]["path"];
  eyebrow?: string;
  title: string;
  lead?: string;
  meta?: string;
  children: ReactNode;
}) {
  return (
    <div className="cr-site">
      {/* The title and the lead line, so they don't reflow when their fonts land. And the green
          ground's grain, which the stylesheet only asks for late: on a phone the header is shorter
          than the screen, so its grain counts as the page's main paint. */}
      <FontPreload faces={["cabinet-900", "commissioner-500"]} />
      <link rel="preload" as="image" href="/kit/ground/grain-emerald.webp" fetchPriority="high" />
      <Nav base="/" />
      <main>
        <section className="cr-doc-hero cr-g-emerald">
          <div className="cr-doc-hero-in">
            {eyebrow && <p className="cr-eyebrow">{eyebrow}</p>}
            <h1>{title}</h1>
            {lead && <p className="cr-doc-lead">{lead}</p>}
            <div className="cr-doc-meta">
              <nav aria-label="Policies and support" className="cr-doc-pills">
                {DOC_PAGES.map((d) => (
                  <Link key={d.path} href={d.path} aria-current={d.path === path ? "page" : undefined}>
                    {d.label}
                  </Link>
                ))}
              </nav>
              {meta && <span>{meta}</span>}
            </div>
          </div>
        </section>
        <section className="cr-doc-main cr-g-ivory">{children}</section>
      </main>
      <SiteFooter />
    </div>
  );
}
