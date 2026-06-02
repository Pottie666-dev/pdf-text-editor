import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { Router } from "express";
import multer from "multer";
import { logger } from "../lib/logger";
import type { Request, Response } from "express";

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const ok =
      file.mimetype === "application/pdf" ||
      file.originalname.toLowerCase().endsWith(".pdf");
    if (ok) cb(null, true);
    else cb(new Error("Only PDF files are accepted"));
  },
});

interface TextItem {
  id: string;
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  pageIndex: number;
}

interface PdfPage {
  width: number;
  height: number;
}

// POST /api/pdf/analyze — extract text blocks with positions
router.post("/pdf/analyze", upload.single("file"), async (req: Request, res: Response) => {
  if (!req.file) {
    res.status(400).json({ error: "No PDF file provided" });
    return;
  }

  const pages: PdfPage[] = [];
  const items: TextItem[] = [];

  const pagerender = async (page: unknown): Promise<string> => {
    const p = page as Record<string, (...args: unknown[]) => unknown>;

    let vpWidth = 595;
    let vpHeight = 842;
    try {
      const vp = p.getViewport({ scale: 1 }) as { width: number; height: number };
      if (vp?.width) { vpWidth = vp.width; vpHeight = vp.height; }
    } catch {
      try {
        const vp = p.getViewport(1) as { width: number; height: number };
        if (vp?.width) { vpWidth = vp.width; vpHeight = vp.height; }
      } catch { /* use A4 defaults */ }
    }

    const pageIndex = pages.length;
    pages.push({ width: vpWidth, height: vpHeight });

    try {
      const tc = await p.getTextContent({ normalizeWhitespace: false }) as {
        items: Array<{
          str?: string;
          transform?: number[];
          width?: number;
          height?: number;
        }>;
      };

      tc.items.forEach((item, idx) => {
        const str = item.str ?? "";
        if (!str.trim()) return;
        const [a = 12, b = 0, , , tx = 0, ty = 0] = item.transform ?? [];
        const fontSize = Math.max(Math.sqrt(a * a + b * b), 4);
        const w = (item.width ?? 0) > 0 ? item.width! : str.length * fontSize * 0.55;
        const h = (item.height ?? 0) > 0 ? item.height! : fontSize;
        items.push({
          id: `p${pageIndex}-i${idx}`,
          str,
          x: tx,
          y: ty,
          width: w,
          height: h,
          fontSize,
          pageIndex,
        });
      });
    } catch (err) {
      logger.warn({ err, pageIndex }, "Failed to extract text items from page");
    }

    return "";
  };

  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = await import("pdf-parse/lib/pdf-parse.js") as any;
    // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-member-access
    const parse: (buf: Buffer, opts: unknown) => Promise<unknown> =
      typeof mod.default === "function" ? mod.default : mod;
    await parse(req.file.buffer, { pagerender });

    res.json({ pages, items });
  } catch (err) {
    logger.error({ err }, "Failed to analyze PDF");
    res.status(422).json({ error: "Failed to extract text positions from PDF" });
  }
});

// POST /api/pdf/generate — build a new PDF from edited text items
router.post("/pdf/generate", async (req: Request, res: Response) => {
  const { pages, items } = req.body as { pages: PdfPage[]; items: TextItem[] };

  if (!Array.isArray(pages) || pages.length === 0) {
    res.status(400).json({ error: "pages array is required" });
    return;
  }
  if (!Array.isArray(items)) {
    res.status(400).json({ error: "items array is required" });
    return;
  }

  try {
    const pdfDoc = await PDFDocument.create();
    const font = await pdfDoc.embedFont(StandardFonts.Helvetica);

    for (let pageIdx = 0; pageIdx < pages.length; pageIdx++) {
      const pd = pages[pageIdx];
      const page = pdfDoc.addPage([pd.width, pd.height]);

      page.drawRectangle({
        x: 0, y: 0,
        width: pd.width, height: pd.height,
        color: rgb(1, 1, 1),
      });

      const pageItems = items.filter((it) => it.pageIndex === pageIdx);
      for (const item of pageItems) {
        const str = item.str?.trim();
        if (!str) continue;
        const size = Math.max(item.fontSize, 4);
        const x = Math.max(0, item.x);
        const y = Math.max(size, Math.min(item.y, pd.height - 1));

        try {
          page.drawText(str, { x, y, size, font, color: rgb(0, 0, 0) });
        } catch {
          try {
            page.drawText(
              str.replace(/[^\x20-\x7E]/g, ""),
              { x, y, size, font, color: rgb(0, 0, 0) },
            );
          } catch { /* skip item */ }
        }
      }
    }

    const pdfBytes = await pdfDoc.save();
    res.json({ pdf: Buffer.from(pdfBytes).toString("base64") });
  } catch (err) {
    logger.error({ err }, "Failed to generate PDF");
    res.status(500).json({ error: "Failed to generate PDF" });
  }
});

export default router;
