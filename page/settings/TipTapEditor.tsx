import { useEffect, useRef, useMemo, useState, useCallback } from "react";
import { useEditor, EditorContent, useEditorState } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Link from "@tiptap/extension-link";
import Underline from "@tiptap/extension-underline";
import Placeholder from "@tiptap/extension-placeholder";
import Image from "@tiptap/extension-image";
import TaskList from "@tiptap/extension-task-list";
import TaskItem from "@tiptap/extension-task-item";
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Link as LinkIcon,
  List,
  ListOrdered,
  ListChecks,
  Quote,
  Code,
  Minus,
  RemoveFormatting,
  ImagePlus,
  X,
} from "lucide-react";
import "./TipTapEditor.css";

// ── Types ──────────────────────────────────────────────────────────

interface EditorViewState {
  scrollTop: number;
  selectionFrom: number;
  selectionTo: number;
}

interface TipTapEditorProps {
  content?: string;
  placeholder?: string;
  onChange?: (html: string, text: string) => void;
  className?: string;
  autofocus?: boolean;
  /** When provided, enables image support (paste, drop, toolbar button). */
  onImagePaste?: (file: File) => Promise<string | null>;
  onImageDrop?: (file: File) => Promise<string | null>;
  /** Handle native file drop from Finder (Tauri drag-drop). Receives file path, returns image URL. */
  onNativeFileDrop?: (filePath: string) => Promise<string | null>;
  /** Transform stored src → displayable URL (e.g. relative path → asset:// URL). */
  resolveImageSrc?: (src: string) => string;
  /** Transform displayable URL → stored src (e.g. asset:// URL → relative path). */
  unresolveImageSrc?: (src: string) => string;
  /** Restore saved view state (scroll position + cursor) on mount. */
  initialViewState?: EditorViewState;
  /** Called when scroll or selection changes. Debounce externally if needed. */
  onViewStateChange?: (state: EditorViewState) => void;
}

// ── Toolbar Button ─────────────────────────────────────────────────

function ToolbarButton({
  onClick,
  active = false,
  disabled = false,
  children,
  title,
}: {
  onClick: () => void;
  active?: boolean;
  disabled?: boolean;
  children: React.ReactNode;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`comp-tiptap-editor__toolbar-btn flex items-center justify-center w-6 h-6 rounded ${
        active
          ? "comp-tiptap-editor__toolbar-btn--active bg-foreground/10 text-foreground"
          : "text-foreground/60 hover:bg-foreground/5 hover:text-foreground/80"
      } disabled:opacity-30`}
    >
      {children}
    </button>
  );
}

function ToolbarSeparator() {
  return (
    <div className="comp-tiptap-editor__toolbar-separator w-px h-4 bg-border mx-1 shrink-0" />
  );
}

// ── Helpers ─────────────────────────────────────────────────────────

function isImageFile(file: File): boolean {
  return /^image\/(png|jpe?g|gif|webp|bmp|avif|svg\+xml)$/i.test(file.type);
}

/** Transform all <img src="..."> in HTML using a src mapper. */
function transformImgSrc(html: string, mapper: (src: string) => string): string {
  return html.replace(/<img\s([^>]*?)src="([^"]*)"([^>]*?)>/g, (_match, before, src, after) => {
    return `<img ${before}src="${mapper(src)}"${after}>`;
  });
}

// ── Main Component ─────────────────────────────────────────────────

export type { EditorViewState };

export default function TipTapEditor({
  content = "",
  placeholder = "Write something...",
  onChange,
  className = "",
  autofocus = false,
  onImagePaste,
  onImageDrop,
  onNativeFileDrop,
  resolveImageSrc,
  unresolveImageSrc,
  initialViewState,
  onViewStateChange,
}: TipTapEditorProps) {
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onImagePasteRef = useRef(onImagePaste);
  onImagePasteRef.current = onImagePaste;
  const onImageDropRef = useRef(onImageDrop);
  onImageDropRef.current = onImageDrop;
  const onNativeFileDropRef = useRef(onNativeFileDrop);
  onNativeFileDropRef.current = onNativeFileDrop;
  const unresolveImageSrcRef = useRef(unresolveImageSrc);
  unresolveImageSrcRef.current = unresolveImageSrc;
  const editorContentRef = useRef<HTMLDivElement>(null);

  const enableImages = !!(onImagePaste || onImageDrop || onNativeFileDrop);

  // Resolve image src in content for display
  const resolvedContent = useMemo(() => {
    if (!resolveImageSrc || !content) return content;
    return transformImgSrc(content, resolveImageSrc);
  }, [content, resolveImageSrc]);

  const extensions = useMemo(() => {
    const exts = [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        bulletList: { keepMarks: true, keepAttributes: false },
        orderedList: { keepMarks: true, keepAttributes: false },
      }),
      Link.configure({
        openOnClick: true,
        autolink: true,
        HTMLAttributes: { class: "comp-tiptap-editor__link" },
      }),
      Underline,
      Placeholder.configure({
        placeholder,
      }),
      TaskList,
      TaskItem.configure({ nested: true }),
    ];
    if (enableImages) {
      exts.push(
        Image.configure({
          inline: false,
          allowBase64: false,
        }) as typeof exts[number],
      );
    }
    return exts;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enableImages, placeholder]);

  const editor = useEditor({
    extensions,
    content: resolvedContent,
    autofocus,
    editorProps: {
      attributes: {
        autocomplete: "off",
        autocorrect: "off",
        autocapitalize: "off",
        spellcheck: "false",
      },
      handleDrop: (view, event, _slice, moved) => {
        if (moved || !onImageDropRef.current) return false;
        const files = event.dataTransfer?.files;
        if (!files?.length) return false;
        const imageFile = Array.from(files).find(isImageFile);
        if (!imageFile) return false;
        event.preventDefault();
        onImageDropRef.current(imageFile).then((url) => {
          if (url && view.state) {
            const { tr, schema } = view.state;
            const pos = view.posAtCoords({ left: event.clientX, top: event.clientY });
            const node = schema.nodes.image.create({ src: url });
            const transaction = tr.insert(pos?.pos ?? tr.doc.content.size, node);
            view.dispatch(transaction);
          }
        });
        return true;
      },
      handlePaste: (view, event) => {
        if (!onImagePasteRef.current) return false;
        const items = event.clipboardData?.items;
        if (!items) return false;
        for (const item of Array.from(items)) {
          if (item.type.startsWith("image/")) {
            const file = item.getAsFile();
            if (!file) continue;
            event.preventDefault();
            onImagePasteRef.current(file).then((url) => {
              if (url && view.state) {
                const { tr, schema } = view.state;
                const node = schema.nodes.image.create({ src: url });
                const transaction = tr.insert(tr.selection.from, node);
                view.dispatch(transaction);
              }
            });
            return true;
          }
        }
        return false;
      },
    },
    onUpdate: ({ editor: ed }) => {
      let html = ed.getHTML();
      // Unresolve image src before persisting
      if (unresolveImageSrcRef.current) {
        html = transformImgSrc(html, unresolveImageSrcRef.current);
      }
      // Track the editor's own output so the sync effect doesn't re-set content
      contentRef.current = resolveImageSrc ? transformImgSrc(html, resolveImageSrc) : html;
      onChangeRef.current?.(html, ed.getText());
    },
  });

  // Sync external content changes into the editor
  const contentRef = useRef(resolvedContent);
  useEffect(() => {
    if (!editor) return;
    if (resolvedContent !== contentRef.current) {
      contentRef.current = resolvedContent;
      editor.commands.setContent(resolvedContent, { emitUpdate: false });
    }
  }, [resolvedContent, editor]);

  const editorState = useEditorState({
    editor,
    selector: (ctx) => {
      if (!ctx.editor) return {};
      return {
        isBold: ctx.editor.isActive("bold"),
        isItalic: ctx.editor.isActive("italic"),
        isUnderline: ctx.editor.isActive("underline"),
        isStrike: ctx.editor.isActive("strike"),
        isLink: ctx.editor.isActive("link"),
        isBulletList: ctx.editor.isActive("bulletList"),
        isOrderedList: ctx.editor.isActive("orderedList"),
        isTaskList: ctx.editor.isActive("taskList"),
        isBlockquote: ctx.editor.isActive("blockquote"),
        isCode: ctx.editor.isActive("code"),
        isHeading1: ctx.editor.isActive("heading", { level: 1 }),
        isHeading2: ctx.editor.isActive("heading", { level: 2 }),
        isHeading3: ctx.editor.isActive("heading", { level: 3 }),
      };
    },
  });

  // ── Tauri native drag-drop (images from Finder) ──
  const editorRef = useRef(editor);
  editorRef.current = editor;

  useEffect(() => {
    if (!onNativeFileDropRef.current) return;
    const IMAGE_EXTS = /\.(png|jpe?g|gif|webp|bmp|avif|svg)$/i;

    // Native file drops (OS paths) do not reach a page in the iframe tier;
    // images are added with the toolbar instead.
    void IMAGE_EXTS;
  }, [enableImages]);

  // ── View state persistence (scroll + cursor) ──
  const onViewStateChangeRef = useRef(onViewStateChange);
  onViewStateChangeRef.current = onViewStateChange;
  const viewStateRestoredRef = useRef(false);

  // Restore scroll + selection after editor mounts
  useEffect(() => {
    if (!editor || !initialViewState || viewStateRestoredRef.current) return;
    viewStateRestoredRef.current = true;
    // Restore selection (clamp to doc size)
    const docSize = editor.state.doc.content.size;
    const from = Math.min(initialViewState.selectionFrom, docSize);
    const to = Math.min(initialViewState.selectionTo, docSize);
    try { editor.commands.setTextSelection({ from, to }); } catch { /* ignore */ }
    // Restore scroll after a frame so the DOM has rendered
    requestAnimationFrame(() => {
      const scrollEl = editorContentRef.current;
      if (scrollEl && initialViewState.scrollTop) {
        scrollEl.scrollTop = initialViewState.scrollTop;
      }
    });
  }, [editor, initialViewState]);

  // Track selection changes
  useEffect(() => {
    if (!editor || !onViewStateChangeRef.current) return;
    const handler = () => {
      const cb = onViewStateChangeRef.current;
      if (!cb) return;
      const { from, to } = editor.state.selection;
      const scrollTop = editorContentRef.current?.scrollTop ?? 0;
      cb({ scrollTop, selectionFrom: from, selectionTo: to });
    };
    editor.on("selectionUpdate", handler);
    return () => { editor.off("selectionUpdate", handler); };
  }, [editor]);

  // Track scroll changes
  useEffect(() => {
    const scrollEl = editorContentRef.current;
    if (!scrollEl || !onViewStateChangeRef.current) return;
    const handler = () => {
      const cb = onViewStateChangeRef.current;
      if (!cb || !editor) return;
      const { from, to } = editor.state.selection;
      cb({ scrollTop: scrollEl.scrollTop, selectionFrom: from, selectionTo: to });
    };
    scrollEl.addEventListener("scroll", handler, { passive: true });
    return () => scrollEl.removeEventListener("scroll", handler);
  }, [editor]);

  // ── Image lightbox ──
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  useEffect(() => {
    if (!lightboxSrc) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxSrc(null);
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [lightboxSrc]);

  // ── Link input state ──
  const [showLinkInput, setShowLinkInput] = useState(false);
  const [linkUrl, setLinkUrl] = useState("");
  const linkInputRef = useRef<HTMLInputElement>(null);
  const savedSelectionRef = useRef<{ from: number; to: number } | null>(null);

  const handleLinkSubmit = useCallback(() => {
    let url = linkUrl.trim();
    if (url && editor) {
      if (!/^https?:\/\//i.test(url)) url = "https://" + url;
      try {
        const parsed = new URL(url);
        if (!parsed.hostname.includes(".")) return;
        // Restore saved selection before applying link
        const sel = savedSelectionRef.current;
        if (sel) {
          editor.chain().focus().setTextSelection(sel).setLink({ href: url }).run();
        } else {
          editor.chain().focus().setLink({ href: url }).run();
        }
      } catch {
        return;
      }
    }
    savedSelectionRef.current = null;
    setShowLinkInput(false);
    setLinkUrl("");
  }, [linkUrl, editor]);

  const handleLinkRemove = useCallback(() => {
    if (editor) {
      const sel = savedSelectionRef.current;
      if (sel) {
        editor.chain().focus().setTextSelection(sel).unsetLink().run();
      } else {
        editor.chain().focus().unsetLink().run();
      }
    }
    savedSelectionRef.current = null;
    setShowLinkInput(false);
    setLinkUrl("");
  }, [editor]);

  const handleLinkCancel = useCallback(() => {
    savedSelectionRef.current = null;
    setShowLinkInput(false);
    setLinkUrl("");
    editor?.chain().focus().run();
  }, [editor]);

  // Auto-show URL input when cursor is inside a link
  const linkInputOpenedByCursor = useRef(false);
  useEffect(() => {
    if (!editor) return;
    if (editorState.isLink) {
      const href = editor.getAttributes("link").href || "";
      const { from, to } = editor.state.selection;
      savedSelectionRef.current = { from, to };
      setLinkUrl(href);
      setShowLinkInput(true);
      linkInputOpenedByCursor.current = true;
    } else if (linkInputOpenedByCursor.current) {
      setShowLinkInput(false);
      setLinkUrl("");
      savedSelectionRef.current = null;
      linkInputOpenedByCursor.current = false;
    }
  }, [editorState.isLink, editor]);

  if (!editor) return null;

  return (
    <div className={`comp-tiptap-editor flex flex-col ${className}`}>
      {/* Toolbar */}
      <div className="comp-tiptap-editor__toolbar flex items-center gap-0.5 px-2 h-8 shrink-0 border-b-[0.5px] border-border overflow-x-auto">
        {/* Inline formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBold().run()}
          active={!!editorState.isBold}
          title="Bold"
        >
          <Bold size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleItalic().run()}
          active={!!editorState.isItalic}
          title="Italic"
        >
          <Italic size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleUnderline().run()}
          active={!!editorState.isUnderline}
          title="Underline"
        >
          <UnderlineIcon size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleStrike().run()}
          active={!!editorState.isStrike}
          title="Strikethrough"
        >
          <Strikethrough size={14} />
        </ToolbarButton>

        <ToolbarSeparator />

        {/* Link */}
        <ToolbarButton
          onClick={() => {
            if (editorState.isLink) {
              editor.chain().focus().unsetLink().run();
            } else {
              const { from, to } = editor.state.selection;
              savedSelectionRef.current = { from, to };
              setShowLinkInput(true);
              setLinkUrl("");
              linkInputOpenedByCursor.current = false;
              requestAnimationFrame(() => linkInputRef.current?.focus());
            }
          }}
          active={!!editorState.isLink}
          title="Link"
        >
          <LinkIcon size={14} />
        </ToolbarButton>

        <ToolbarSeparator />

        {/* Lists */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBulletList().run()}
          active={!!editorState.isBulletList}
          title="Bullet List"
        >
          <List size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleOrderedList().run()}
          active={!!editorState.isOrderedList}
          title="Ordered List"
        >
          <ListOrdered size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleTaskList().run()}
          active={!!editorState.isTaskList}
          title="Task List"
        >
          <ListChecks size={14} />
        </ToolbarButton>

        <ToolbarSeparator />

        {/* Block */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleBlockquote().run()}
          active={!!editorState.isBlockquote}
          title="Blockquote"
        >
          <Quote size={14} />
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleCode().run()}
          active={!!editorState.isCode}
          title="Code"
        >
          <Code size={14} />
        </ToolbarButton>

        <ToolbarSeparator />

        {/* Headings */}
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
          active={!!editorState.isHeading1}
          title="Heading 1"
        >
          <span className="comp-tiptap-editor__heading-label text-[10px] font-semibold leading-none">H1</span>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
          active={!!editorState.isHeading2}
          title="Heading 2"
        >
          <span className="comp-tiptap-editor__heading-label text-[10px] font-semibold leading-none">H2</span>
        </ToolbarButton>
        <ToolbarButton
          onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
          active={!!editorState.isHeading3}
          title="Heading 3"
        >
          <span className="comp-tiptap-editor__heading-label text-[10px] font-semibold leading-none">H3</span>
        </ToolbarButton>

        <ToolbarSeparator />

        {/* Horizontal Rule */}
        <ToolbarButton
          onClick={() => editor.chain().focus().setHorizontalRule().run()}
          title="Horizontal Rule"
        >
          <Minus size={14} />
        </ToolbarButton>

        {/* Clear Formatting */}
        <ToolbarButton
          onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
          title="Clear Formatting"
        >
          <RemoveFormatting size={14} />
        </ToolbarButton>

        {/* Image — only shown when image handlers are provided */}
        {enableImages && (
          <>
            <ToolbarSeparator />
            <ToolbarButton
              onClick={() => {
                const input = document.createElement("input");
                input.type = "file";
                input.accept = "image/*";
                input.onchange = async () => {
                  const file = input.files?.[0];
                  if (!file || !onImagePasteRef.current) return;
                  const url = await onImagePasteRef.current(file);
                  if (url) {
                    editor.chain().focus().setImage({ src: url }).run();
                  }
                };
                input.click();
              }}
              title="Insert Image"
            >
              <ImagePlus size={14} />
            </ToolbarButton>
          </>
        )}
      </div>

      {/* Link URL input bar */}
      {showLinkInput && (
        <div className="comp-tiptap-editor__link-input flex items-center gap-1.5 px-2 h-8 shrink-0 border-b-[0.5px] border-border bg-foreground/[0.03]">
          <LinkIcon size={12} className="shrink-0 opacity-70" />
          <input
            ref={linkInputRef}
            type="text"
            className="comp-tiptap-editor__link-url-field flex-1 min-w-0 bg-transparent border-none outline-none py-0"
            placeholder="Enter URL..."
            value={linkUrl}
            onChange={(e) => setLinkUrl(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { e.preventDefault(); handleLinkSubmit(); }
              if (e.key === "Escape") { e.preventDefault(); handleLinkCancel(); }
            }}
            autoComplete="off"
            autoCorrect="off"
            autoCapitalize="off"
            spellCheck={false}
          />
          <button
            type="button"
            className="comp-tiptap-editor__link-apply flex items-center justify-center px-2 h-5 rounded bg-foreground/10 hover:bg-foreground/15 text-foreground/80"
            onClick={handleLinkSubmit}
          >
            Apply
          </button>
          {editorState.isLink && (
            <button
              type="button"
              className="comp-tiptap-editor__link-remove flex items-center justify-center px-2 h-5 rounded hover:bg-red-500/15 text-foreground/70 hover:text-red-500"
              onClick={handleLinkRemove}
              title="Remove link"
            >
              <X size={12} />
            </button>
          )}
          <button
            type="button"
            className="comp-tiptap-editor__link-cancel flex items-center justify-center w-5 h-5 rounded hover:bg-foreground/10 text-foreground/60"
            onClick={handleLinkCancel}
          >
            <X size={12} />
          </button>
        </div>
      )}

      {/* Editor content */}
      <div
        ref={editorContentRef}
        className="comp-tiptap-editor__content flex-1 min-h-0 overflow-y-auto"
        onClick={(e) => {
          const target = e.target as HTMLElement;
          if (target.tagName === "IMG") {
            e.preventDefault();
            setLightboxSrc((target as HTMLImageElement).src);
          }
        }}
      >
        <EditorContent editor={editor} className="comp-tiptap-editor__prosemirror h-full" />
      </div>

      {/* Image lightbox */}
      {lightboxSrc && (
        <div
          className="comp-tiptap-editor__lightbox fixed inset-0 z-50 flex items-center justify-center bg-black/80"
          onClick={() => setLightboxSrc(null)}
        >
          <img
            src={lightboxSrc}
            className="comp-tiptap-editor__lightbox-img max-w-[90vw] max-h-[90vh] object-contain rounded"
            onClick={(e) => e.stopPropagation()}
            alt=""
          />
        </div>
      )}
    </div>
  );
}
