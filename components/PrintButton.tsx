"use client";

/** Prints the document, which the print styles in legal.css lay out like the PDF. */
export default function PrintButton() {
  return (
    <button type="button" className="cr-lg-print" onClick={() => window.print()}>
      Print or save as PDF
    </button>
  );
}
