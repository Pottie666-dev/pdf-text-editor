import { Feather } from "@expo/vector-icons";
import * as FileSystem from "expo-file-system/legacy";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import * as Sharing from "expo-sharing";
import React, { useCallback, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
} from "react-native-reanimated";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useDocuments } from "@/context/DocumentsContext";
import { useColors } from "@/hooks/useColors";
import type { TextItem } from "@/types";

const MIN_ZOOM = 0.5;
const MAX_ZOOM = 3.0;

function clampZoom(z: number) {
  "worklet";
  return Math.min(Math.max(z, MIN_ZOOM), MAX_ZOOM);
}

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width: screenWidth } = useWindowDimensions();
  const { getDocument, updateDocument, renameDocument, deleteDocument } = useDocuments();

  const document = getDocument(id ?? "");

  const [currentItems, setCurrentItems] = useState<TextItem[]>(document?.items ?? []);
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [downloading, setDownloading] = useState(false);

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState("");

  const [renamingTitle, setRenamingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(document?.name ?? "");
  const titleInputRef = useRef<TextInput>(null);
  const scrollRef = useRef<ScrollView>(null);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const [zoomLevel, setZoomLevel] = useState(1.0);
  const zoomSV = useSharedValue(1.0);
  const pinchStartZoom = useSharedValue(1.0);

  const setZoom = useCallback(
    (z: number) => {
      const clamped = clampZoom(z);
      const snapped = Math.round(clamped * 4) / 4;
      setZoomLevel(snapped);
      zoomSV.value = snapped;
    },
    [zoomSV],
  );

  const resetZoom = useCallback(() => {
    setZoomLevel(1.0);
    zoomSV.value = 1.0;
    pinchStartZoom.value = 1.0;
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
  }, [zoomSV, pinchStartZoom]);

  const pinchGesture = Gesture.Pinch()
    .onBegin(() => {
      pinchStartZoom.value = zoomSV.value;
    })
    .onUpdate((e) => {
      const next = clampZoom(pinchStartZoom.value * e.scale);
      zoomSV.value = next;
      runOnJS(setZoomLevel)(next);
    })
    .onEnd(() => {
      const snapped = Math.round(zoomSV.value * 4) / 4;
      zoomSV.value = snapped;
      runOnJS(setZoomLevel)(snapped);
    });

  const doubleTapGesture = Gesture.Tap()
    .numberOfTaps(2)
    .onEnd(() => {
      runOnJS(resetZoom)();
    });

  const combinedGesture = Gesture.Simultaneous(pinchGesture, doubleTapGesture);

  const animatedContentStyle = useAnimatedStyle(() => ({
    transform: [{ scale: zoomSV.value }],
    transformOrigin: "top center",
  }));

  const basePageWidth = screenWidth - 24;

  const pageOffsets = useMemo(() => {
    if (!document?.pages) return [] as number[];
    const offsets: number[] = [];
    let acc = 0;
    for (const page of document.pages) {
      offsets.push(acc);
      const scale = basePageWidth / page.width;
      acc += page.height * scale * zoomLevel + 24 + 20;
    }
    return offsets;
  }, [document?.pages, basePageWidth, zoomLevel]);

  const allText = currentItems.map((i) => i.str.trim()).filter(Boolean).join(" ");
  const wordCount = allText ? allText.split(/\s+/).length : 0;

  const commitPendingEdit = useCallback(() => {
    if (!editingId) return;
    setCurrentItems((prev) =>
      prev.map((i) => (i.id === editingId ? { ...i, str: editDraft } : i)),
    );
    setHasChanges(true);
    setEditingId(null);
    setEditDraft("");
  }, [editingId, editDraft]);

  const handleItemPress = useCallback(
    (item: TextItem, pageIdx: number) => {
      if (editingId === item.id) return;
      commitPendingEdit();
      setEditingId(item.id);
      setEditDraft(item.str);

      if (pageOffsets[pageIdx] !== undefined && document?.pages[pageIdx]) {
        const page = document.pages[pageIdx];
        const scale = (basePageWidth / page.width) * zoomLevel;
        const itemH = item.height > 0 ? item.height : item.fontSize;
        const itemScreenY = (page.height - item.y - itemH) * scale;
        const absY = pageOffsets[pageIdx] + 24 + itemScreenY;
        scrollRef.current?.scrollTo({ y: Math.max(0, absY - 130), animated: true });
      }
    },
    [editingId, commitPendingEdit, pageOffsets, document?.pages, basePageWidth, zoomLevel],
  );

  const handleItemBlur = useCallback(() => {
    commitPendingEdit();
  }, [commitPendingEdit]);

  const handleSave = async () => {
    if (!id || saving) return;
    setSaving(true);
    try {
      await updateDocument(id, currentItems);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setHasChanges(false);
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    if (!document) return;
    commitPendingEdit();
    setDownloading(true);
    try {
      const domain = process.env.EXPO_PUBLIC_DOMAIN;
      const response = await fetch(`https://${domain}/api/pdf/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pages: document.pages, items: currentItems }),
      });

      if (!response.ok) throw new Error("Server error");
      const { pdf } = (await response.json()) as { pdf: string };

      if (Platform.OS === "web") {
        const bytes = Uint8Array.from(atob(pdf), (c) => c.charCodeAt(0));
        const blob = new Blob([bytes], { type: "application/pdf" });
        const url = URL.createObjectURL(blob);
        const a = (globalThis as Record<string, unknown>).document as
          | { createElement: (tag: string) => HTMLAnchorElement }
          | undefined;
        if (a) {
          const link = a.createElement("a");
          link.href = url;
          link.download = `${document.name}_edited.pdf`;
          link.click();
          URL.revokeObjectURL(url);
        }
      } else {
        const safe = document.name.replace(/[^a-z0-9_\-.]/gi, "_");
        const fileUri = `${FileSystem.documentDirectory ?? ""}${safe}_edited.pdf`;
        await FileSystem.writeAsStringAsync(fileUri, pdf, {
          encoding: FileSystem.EncodingType.Base64,
        });
        await Sharing.shareAsync(fileUri, {
          mimeType: "application/pdf",
          UTI: "com.adobe.pdf",
          dialogTitle: `${document.name} — edited`,
        });
      }

      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    } catch {
      Alert.alert("Download Failed", "Could not generate the PDF. Please try again.");
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
    } finally {
      setDownloading(false);
    }
  };

  const startRename = () => {
    setTitleDraft(document?.name ?? "");
    setRenamingTitle(true);
    setTimeout(() => titleInputRef.current?.focus(), 80);
  };

  const commitRename = async () => {
    setRenamingTitle(false);
    const trimmed = titleDraft.trim();
    if (trimmed && trimmed !== document?.name && id) {
      await renameDocument(id, trimmed);
      await Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
  };

  const handleDelete = () => {
    Alert.alert(
      "Delete Document",
      `Delete "${document?.name ?? "this document"}"? This cannot be undone.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            if (id) await deleteDocument(id);
            router.back();
          },
        },
      ],
    );
  };

  const handleBack = () => {
    if (hasChanges) {
      Alert.alert("Unsaved Changes", "Do you want to save before leaving?", [
        { text: "Discard", style: "destructive", onPress: () => router.back() },
        {
          text: "Save & Exit",
          onPress: async () => {
            await handleSave();
            router.back();
          },
        },
      ]);
    } else {
      router.back();
    }
  };

  if (!document || !document.pages?.length) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.headerBar, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: colors.mutedForeground }]}>
            Document not found. Please re-upload the PDF.
          </Text>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
      keyboardVerticalOffset={0}
    >
      <View
        style={[
          styles.headerBar,
          { paddingTop: topPad + 8, borderBottomColor: colors.border },
        ]}
      >
        <TouchableOpacity onPress={handleBack} style={styles.iconBtn}>
          <Feather name="arrow-left" size={22} color={colors.foreground} />
        </TouchableOpacity>

        <View style={styles.headerMid}>
          {renamingTitle ? (
            <TextInput
              ref={titleInputRef}
              style={[
                styles.titleInput,
                { color: colors.foreground, borderBottomColor: colors.primary },
              ]}
              value={titleDraft}
              onChangeText={setTitleDraft}
              onBlur={commitRename}
              onSubmitEditing={commitRename}
              returnKeyType="done"
              selectTextOnFocus
              autoCapitalize="words"
            />
          ) : (
            <TouchableOpacity onPress={startRename} style={styles.titleRow} activeOpacity={0.7}>
              <Text style={[styles.docTitle, { color: colors.foreground }]} numberOfLines={1}>
                {document.name}
              </Text>
              <Feather name="edit-2" size={12} color={colors.mutedForeground} style={styles.editIcon} />
            </TouchableOpacity>
          )}
          <Text style={[styles.docMeta, { color: colors.mutedForeground }]}>
            {wordCount.toLocaleString()} words · {document.pageCount}{" "}
            {document.pageCount === 1 ? "page" : "pages"}
          </Text>
        </View>

        <View style={styles.headerRight}>
          <View style={[styles.zoomControl, { borderColor: colors.border }]}>
            <TouchableOpacity
              onPress={() => setZoom(zoomLevel - 0.25)}
              style={styles.zoomBtn}
              disabled={zoomLevel <= MIN_ZOOM}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 4 }}
            >
              <Feather
                name="minus"
                size={14}
                color={zoomLevel <= MIN_ZOOM ? colors.mutedForeground : colors.foreground}
              />
            </TouchableOpacity>
            <Text style={[styles.zoomLabel, { color: colors.foreground }]}>
              {Math.round(zoomLevel * 100)}%
            </Text>
            <TouchableOpacity
              onPress={() => setZoom(zoomLevel + 0.25)}
              style={styles.zoomBtn}
              disabled={zoomLevel >= MAX_ZOOM}
              hitSlop={{ top: 6, bottom: 6, left: 4, right: 6 }}
            >
              <Feather
                name="plus"
                size={14}
                color={zoomLevel >= MAX_ZOOM ? colors.mutedForeground : colors.foreground}
              />
            </TouchableOpacity>
          </View>

          {hasChanges && (
            <TouchableOpacity
              onPress={handleSave}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              disabled={saving}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.primaryForeground} />
              ) : (
                <Feather name="check" size={16} color={colors.primaryForeground} />
              )}
            </TouchableOpacity>
          )}
          <TouchableOpacity
            onPress={handleDownload}
            style={styles.iconBtn}
            disabled={downloading}
          >
            {downloading ? (
              <ActivityIndicator size="small" color={colors.primary} />
            ) : (
              <Feather name="share-2" size={20} color={colors.primary} />
            )}
          </TouchableOpacity>
          <TouchableOpacity onPress={handleDelete} style={styles.iconBtn}>
            <Feather name="trash-2" size={20} color={colors.destructive} />
          </TouchableOpacity>
        </View>
      </View>

      <GestureDetector gesture={combinedGesture}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <Text style={[styles.hint, { color: colors.mutedForeground }]}>
            Pinch to zoom · double-tap to reset · tap text to edit
          </Text>

          <Animated.View style={[styles.pagesWrapper, animatedContentStyle]}>
            {document.pages.map((page, pageIdx) => {
              const scale = basePageWidth / page.width;
              const pageHeightPx = page.height * scale;
              const pageItems = currentItems.filter((it) => it.pageIndex === pageIdx);

              return (
                <View key={pageIdx} style={styles.pageOuter}>
                  <Text style={[styles.pageLabel, { color: colors.mutedForeground }]}>
                    Page {pageIdx + 1} / {document.pages.length}
                  </Text>

                  <View
                    style={[
                      styles.pageCanvas,
                      {
                        width: basePageWidth,
                        height: pageHeightPx,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    {pageItems.map((item) => {
                      const itemH = item.height > 0 ? item.height : item.fontSize;
                      const sx = item.x * scale;
                      const sy = (page.height - item.y - itemH) * scale;
                      const sf = Math.max(item.fontSize * scale, 7);
                      const sw = Math.max(
                        item.width > 0 ? item.width * scale : sf * item.str.length * 0.58,
                        12,
                      );
                      const isEditing = editingId === item.id;

                      if (isEditing) {
                        return (
                          <TextInput
                            key={item.id}
                            style={[
                              styles.itemInput,
                              {
                                left: sx,
                                top: sy,
                                fontSize: sf,
                                minWidth: sw,
                                color: colors.primary,
                                backgroundColor: "rgba(79,70,229,0.09)",
                                borderColor: colors.primary,
                              },
                            ]}
                            value={editDraft}
                            onChangeText={setEditDraft}
                            onBlur={handleItemBlur}
                            autoFocus
                            selectTextOnFocus
                            multiline={false}
                          />
                        );
                      }

                      return (
                        <TouchableOpacity
                          key={item.id}
                          style={[styles.itemBtn, { left: sx, top: sy }]}
                          onPress={() => handleItemPress(item, pageIdx)}
                          activeOpacity={0.55}
                          hitSlop={{ top: 3, bottom: 3, left: 2, right: 2 }}
                        >
                          <Text
                            style={[
                              styles.itemText,
                              { fontSize: sf, lineHeight: sf * 1.15 },
                            ]}
                          >
                            {item.str}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>
                </View>
              );
            })}
          </Animated.View>
        </ScrollView>
      </GestureDetector>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center", padding: 32 },
  errorText: { fontSize: 15, fontFamily: "Inter_400Regular", textAlign: "center" },
  headerBar: {
    flexDirection: "row",
    alignItems: "center",
    paddingHorizontal: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  iconBtn: {
    padding: 8,
    borderRadius: 8,
  },
  headerMid: {
    flex: 1,
    alignItems: "center",
    gap: 2,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    maxWidth: "100%",
  },
  docTitle: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.3,
    flexShrink: 1,
  },
  editIcon: { flexShrink: 0 },
  titleInput: {
    fontSize: 16,
    fontFamily: "Inter_600SemiBold",
    letterSpacing: -0.3,
    borderBottomWidth: 1.5,
    paddingBottom: 2,
    minWidth: 80,
    maxWidth: 200,
    textAlign: "center",
  },
  docMeta: {
    fontSize: 11,
    fontFamily: "Inter_400Regular",
  },
  headerRight: {
    flexDirection: "row",
    alignItems: "center",
    gap: 2,
  },
  zoomControl: {
    flexDirection: "row",
    alignItems: "center",
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 8,
    overflow: "hidden",
    marginRight: 4,
  },
  zoomBtn: {
    paddingHorizontal: 7,
    paddingVertical: 6,
  },
  zoomLabel: {
    fontSize: 12,
    fontFamily: "Inter_500Medium",
    minWidth: 38,
    textAlign: "center",
  },
  saveBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  scrollContent: {
    paddingTop: 12,
    paddingBottom: 60,
    alignItems: "center",
  },
  hint: {
    fontSize: 12,
    fontFamily: "Inter_400Regular",
    marginBottom: 14,
    opacity: 0.7,
  },
  pagesWrapper: {
    alignItems: "center",
    width: "100%",
  },
  pageOuter: {
    alignItems: "center",
    marginBottom: 24,
    width: "100%",
  },
  pageLabel: {
    fontSize: 11,
    fontFamily: "Inter_500Medium",
    marginBottom: 6,
    letterSpacing: 0.3,
  },
  pageCanvas: {
    backgroundColor: "#ffffff",
    borderRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: "hidden",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 10,
    elevation: 5,
  },
  itemBtn: {
    position: "absolute",
  },
  itemText: {
    color: "#000000",
    fontFamily: "Inter_400Regular",
  },
  itemInput: {
    position: "absolute",
    borderWidth: 1,
    borderRadius: 2,
    paddingHorizontal: 2,
    paddingVertical: 0,
    fontFamily: "Inter_400Regular",
  },
});
