import { Feather } from "@expo/vector-icons";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import React, { useRef, useState } from "react";
import {
  Alert,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { useDocuments } from "@/context/DocumentsContext";
import { useColors } from "@/hooks/useColors";

export default function EditScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { getDocument, updateDocument, renameDocument, deleteDocument } = useDocuments();

  const document = getDocument(id ?? "");
  const [text, setText] = useState(document?.text ?? "");
  const [hasChanges, setHasChanges] = useState(false);
  const [saving, setSaving] = useState(false);

  const [renamingTitle, setRenamingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(document?.name ?? "");
  const titleInputRef = useRef<TextInput>(null);

  const topPad = Platform.OS === "web" ? 67 : insets.top;

  const handleChange = (val: string) => {
    setText(val);
    setHasChanges(val !== document?.text);
  };

  const handleSave = async () => {
    if (!id || saving) return;
    setSaving(true);
    try {
      await updateDocument(id, text);
      await Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setHasChanges(false);
    } finally {
      setSaving(false);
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

  if (!document) {
    return (
      <View style={[styles.container, { backgroundColor: colors.background }]}>
        <View style={[styles.headerBar, { paddingTop: topPad + 8, borderBottomColor: colors.border }]}>
          <TouchableOpacity onPress={() => router.back()} style={styles.iconBtn}>
            <Feather name="arrow-left" size={22} color={colors.foreground} />
          </TouchableOpacity>
        </View>
        <View style={styles.center}>
          <Text style={[styles.errorText, { color: colors.mutedForeground }]}>
            Document not found.
          </Text>
        </View>
      </View>
    );
  }

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0;

  return (
    <KeyboardAvoidingView
      style={[styles.container, { backgroundColor: colors.background }]}
      behavior={Platform.OS === "ios" ? "padding" : "height"}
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
              style={[styles.titleInput, { color: colors.foreground, borderBottomColor: colors.primary }]}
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
          {hasChanges && (
            <TouchableOpacity
              onPress={handleSave}
              style={[styles.saveBtn, { backgroundColor: colors.primary }]}
              disabled={saving}
            >
              <Feather name="check" size={16} color={colors.primaryForeground} />
            </TouchableOpacity>
          )}
          <TouchableOpacity onPress={handleDelete} style={styles.iconBtn}>
            <Feather name="trash-2" size={20} color={colors.destructive} />
          </TouchableOpacity>
        </View>
      </View>

      <TextInput
        style={[
          styles.editor,
          {
            color: colors.foreground,
            backgroundColor: colors.background,
          },
        ]}
        value={text}
        onChangeText={handleChange}
        multiline
        scrollEnabled
        textAlignVertical="top"
        placeholder="No text extracted. Start typing…"
        placeholderTextColor={colors.mutedForeground}
        autoCapitalize="none"
        autoCorrect={false}
        spellCheck={false}
      />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  center: { flex: 1, alignItems: "center", justifyContent: "center" },
  errorText: { fontSize: 15, fontFamily: "Inter_400Regular" },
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
  editIcon: {
    flexShrink: 0,
  },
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
    gap: 4,
  },
  saveBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  editor: {
    flex: 1,
    paddingHorizontal: 22,
    paddingTop: 18,
    paddingBottom: 24,
    fontSize: 15,
    fontFamily: "Inter_400Regular",
    lineHeight: 25,
  },
});
