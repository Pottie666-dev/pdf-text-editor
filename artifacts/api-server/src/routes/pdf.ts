import { Router } from "express";
import multer from "multer";
import { logger } from "../lib/logger";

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
    // Import the internal lib directly — pdf-parse's index.js tries to read a
    // test fixture on require() which fails when bundled; the lib file is pure.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mod = await import("pdf-parse/lib/pdf-parse.js") as any;
    const parse: (buf: Buffer) => Promise<{ text: string; numpages: number }> =
      // eslint-disable-next-line @typescript-eslint/no-unsafe-member-access
      typeof mod.default === "function" ? mod.default : mod;

    const data = await parse(req.file.buffer);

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
