import { Router } from "express";
import multer from "multer";
import { logger } from "../lib/logger";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type PdfParseFn = (data: Buffer) => Promise<{ text: string; numpages: number }>;

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const isPdf =
      file.mimetype === "application/pdf" ||
      file.originalname.toLowerCase().endsWith(".pdf");
    if (isPdf) cb(null, true);
    else cb(new Error("Only PDF files are accepted"));
  },
});

router.post("/pdf/extract", upload.single("file"), async (req, res) => {
  if (!req.file) {
    res.status(400).json({ error: "No PDF file provided" });
    return;
  }

  try {
    // Dynamic import to handle ESM/CJS interop at runtime
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const pdfModule = (await import("pdf-parse")) as any;
    const pdfParse: PdfParseFn = pdfModule.default ?? pdfModule;
    const data = await pdfParse(req.file.buffer);

    res.json({
      text: data.text as string,
      pageCount: data.numpages as number,
    });
  } catch (err) {
    logger.error({ err }, "Failed to parse PDF");
    res.status(422).json({ error: "Failed to extract text from PDF" });
  }
});

export default router;
