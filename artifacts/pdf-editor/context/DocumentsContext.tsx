import AsyncStorage from "@react-native-async-storage/async-storage";
import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { Document, PdfPage, TextItem } from "@/types";

interface DocumentsContextValue {
  documents: Document[];
  loading: boolean;
  addDocument: (name: string, pages: PdfPage[], items: TextItem[]) => Promise<Document>;
  updateDocument: (id: string, items: TextItem[]) => Promise<void>;
  renameDocument: (id: string, name: string) => Promise<void>;
  deleteDocument: (id: string) => Promise<void>;
  getDocument: (id: string) => Document | undefined;
}

const DocumentsContext = createContext<DocumentsContextValue | null>(null);

const STORAGE_KEY = "@pdf_editor_documents_v2";

export function DocumentsProvider({ children }: { children: React.ReactNode }) {
  const [documents, setDocuments] = useState<Document[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    (async () => {
      try {
        const stored = await AsyncStorage.getItem(STORAGE_KEY);
        if (stored) setDocuments(JSON.parse(stored) as Document[]);
      } catch {
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const persist = async (docs: Document[]) => {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(docs));
  };

  const addDocument = useCallback(
    async (name: string, pages: PdfPage[], items: TextItem[]): Promise<Document> => {
      const doc: Document = {
        id: Date.now().toString() + Math.random().toString(36).substring(2, 9),
        name,
        pageCount: pages.length,
        pages,
        items,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
      const updated = [doc, ...documents];
      setDocuments(updated);
      await persist(updated);
      return doc;
    },
    [documents],
  );

  const updateDocument = useCallback(
    async (id: string, items: TextItem[]): Promise<void> => {
      const updated = documents.map((d) =>
        d.id === id ? { ...d, items, updatedAt: new Date().toISOString() } : d,
      );
      setDocuments(updated);
      await persist(updated);
    },
    [documents],
  );

  const renameDocument = useCallback(
    async (id: string, name: string): Promise<void> => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const updated = documents.map((d) =>
        d.id === id ? { ...d, name: trimmed, updatedAt: new Date().toISOString() } : d,
      );
      setDocuments(updated);
      await persist(updated);
    },
    [documents],
  );

  const deleteDocument = useCallback(
    async (id: string): Promise<void> => {
      const updated = documents.filter((d) => d.id !== id);
      setDocuments(updated);
      await persist(updated);
    },
    [documents],
  );

  const getDocument = useCallback(
    (id: string): Document | undefined => documents.find((d) => d.id === id),
    [documents],
  );

  return (
    <DocumentsContext.Provider
      value={{ documents, loading, addDocument, updateDocument, renameDocument, deleteDocument, getDocument }}
    >
      {children}
    </DocumentsContext.Provider>
  );
}

export function useDocuments(): DocumentsContextValue {
  const ctx = useContext(DocumentsContext);
  if (!ctx) throw new Error("useDocuments must be used within DocumentsProvider");
  return ctx;
}
