import html2canvas from "html2canvas";
import jsPDF from "jspdf";

const captureWidth = 1000;
const margin = 8;

export async function renderProformaPdf(element: HTMLElement) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  const width = pdf.internal.pageSize.getWidth() - 2 * margin;
  const mmPerPixel = width / captureWidth;
  const pageHeight = Math.floor((pdf.internal.pageSize.getHeight() - 2 * margin) / mmPerPixel);
  let top = 0;
  let total = 0;
  do {
    let end = top + pageHeight;
    // Render one A4 at a time: long orders must also fit a mobile browser's canvas limit.
    const canvas = await html2canvas(element, {
      scale: 2, useCORS: true, backgroundColor: "#fff", windowWidth: captureWidth,
      width: captureWidth, height: pageHeight, y: top, scrollX: 0, scrollY: 0,
      onclone(doc, clone) {
        clone.querySelectorAll("[data-pdf-exclude]").forEach(el => el.remove());
        clone.querySelectorAll<HTMLElement>("[data-pdf-table]").forEach(el => el.style.display = "block");
        doc.body.prepend(clone);
        Object.assign(clone.style, { position: "absolute", left: "0", top: "0", margin: "0",
          transform: "none", width: captureWidth + "px", maxWidth: "none", maxHeight: "none", overflow: "visible" });
        const bounds = clone.getBoundingClientRect();
        total = Math.ceil(bounds.height);
        end = Math.min(end, total);
        // Keep individual rows and the totals block together when they fit on a page.
        const blocks = clone.querySelectorAll<HTMLElement>(":scope > :not([data-pdf-table]), tr");
        for (const block of blocks) {
          const rect = block.getBoundingClientRect();
          const start = Math.floor(rect.top - bounds.top);
          if (start > top && start < end && rect.bottom - bounds.top > end) end = start;
        }
      },
    });
    const used = end - top;
    if (used <= 0) throw new Error("Altezza proforma non valida");
    const page = document.createElement("canvas");
    page.width = canvas.width;
    page.height = used * 2;
    const context = page.getContext("2d");
    if (!context) throw new Error("Pagina PDF non disponibile");
    context.drawImage(canvas, 0, 0);
    if (top) pdf.addPage();
    pdf.addImage(page.toDataURL("image/jpeg", 0.92), "JPEG", margin, margin, width, used * mmPerPixel, undefined, "FAST");
    page.width = canvas.width = 0;
    top = end;
  } while (top < total);
  return pdf;
}
