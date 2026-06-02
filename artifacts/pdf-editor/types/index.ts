export interface TextItem {
  id: string;
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  pageIndex: number;
}

export interface PdfPage {
  width: number;
  height: number;
}

export interface Document {
  id: string;
  name: string;
  pageCount: number;
  pages: PdfPage[];
  items: TextItem[];
  createdAt: string;
  updatedAt: string;
}
