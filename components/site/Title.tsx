import type { ElementType } from "react";

/**
 * The headline from the brand graphics: an optional eyebrow ("ACTIVITIES / VOUCHERS", uppercase,
 * sage, widely tracked), then the two-part lowercase headline: "every photo, / in one album." Line
 * one in the ground's ink, line two in its accent. Write the split as " / " in the text.
 */
export default function Title({
  text,
  eyebrow,
  as: Tag = "h2",
  className = "cr-h2",
}: {
  text: string;
  eyebrow?: string;
  as?: ElementType;
  className?: string;
}) {
  const [a, b] = text.split(" / ");
  const head = (
    <Tag className={className}>
      <span className="cr-l1">{b ? `${a} ` : a}</span>
      {b && <span className="cr-l2">{b}</span>}
    </Tag>
  );
  if (!eyebrow) return head;
  return (
    <>
      <p className="cr-eyebrow">{eyebrow}</p>
      {head}
    </>
  );
}
