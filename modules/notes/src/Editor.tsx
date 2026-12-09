import { Extension } from "@tiptap/react";
import { TaskItem, TaskList } from "@tiptap/extension-list";
import { Placeholder } from "@tiptap/extensions";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { EditorContent, useEditor, useEditorState, type Editor as TiptapEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { cn, Icon } from "@life-os/ui";
import { useEffect, useRef } from "react";

const WIKI = /\[\[([^\[\]\n]{1,120})\]\]/g;

/** Highlights [[wiki links]] and makes them clickable. */
function wikiLinks(onOpen: (title: string) => void) {
  return Extension.create({
    name: "wikiLinks",
    addProseMirrorPlugins() {
      return [
        new Plugin({
          key: new PluginKey("wikiLinks"),
          props: {
            decorations(state) {
              const decos: Decoration[] = [];
              state.doc.descendants((node, pos) => {
                if (!node.isText || !node.text) return;
                for (const m of node.text.matchAll(WIKI)) {
                  const from = pos + m.index!;
                  decos.push(Decoration.inline(from, from + m[0].length, { class: "wiki-link", "data-title": m[1]!.trim() }));
                }
              });
              return DecorationSet.create(state.doc, decos);
            },
            handleClick(_view, _pos, event) {
              const el = (event.target as HTMLElement).closest<HTMLElement>(".wiki-link");
              if (!el?.dataset.title) return false;
              onOpen(el.dataset.title);
              return true;
            },
          },
        }),
      ];
    },
  });
}

export function NoteEditor({ content, onChange, onOpenLink }: { content: unknown; onChange: (json: unknown, text: string) => void; onOpenLink: (title: string) => void }) {
  const openRef = useRef(onOpenLink);
  openRef.current = onOpenLink;
  const changeRef = useRef(onChange);
  changeRef.current = onChange;

  const editor = useEditor({
    extensions: [
      StarterKit.configure({ heading: { levels: [2, 3] }, link: { openOnClick: true, autolink: true } }),
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({ placeholder: "اكتب هنا… استخدم [[عنوان]] لربط ملاحظة، و #وسم للتصنيف" }),
      wikiLinks((t) => openRef.current(t)),
    ],
    content: (content as object) ?? "",
    editorProps: { attributes: { dir: "auto", class: "note-prose focus:outline-none min-h-[50vh]" } },
    onUpdate: ({ editor }) => changeRef.current(editor.getJSON(), editor.getText({ blockSeparator: "\n" })),
    immediatelyRender: true,
  });

  useEffect(() => () => editor?.destroy(), [editor]);
  if (!editor) return null;
  return (
    <div>
      <Toolbar editor={editor} />
      <EditorContent editor={editor} />
    </div>
  );
}

function Toolbar({ editor }: { editor: TiptapEditor }) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      h2: e.isActive("heading", { level: 2 }),
      h3: e.isActive("heading", { level: 3 }),
      bold: e.isActive("bold"),
      italic: e.isActive("italic"),
      bullet: e.isActive("bulletList"),
      ordered: e.isActive("orderedList"),
      task: e.isActive("taskList"),
      quote: e.isActive("blockquote"),
    }),
  });
  const btn = (label: string, active: boolean, run: () => void, content: React.ReactNode) => (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={active}
      onMouseDown={(e) => e.preventDefault()}
      onClick={run}
      className={cn("grid h-8 min-w-8 place-items-center rounded-lg px-2 text-xs font-semibold transition-colors", active ? "bg-accent/15 text-accent" : "text-muted hover:bg-surface-2 hover:text-ink")}
    >
      {content}
    </button>
  );
  const c = () => editor.chain().focus();
  return (
    <div className="sticky top-0 z-10 -mx-2 mb-4 flex flex-wrap items-center gap-0.5 rounded-xl border border-line bg-surface/95 p-1 backdrop-blur">
      {btn("عنوان كبير", state.h2, () => c().toggleHeading({ level: 2 }).run(), "H2")}
      {btn("عنوان فرعي", state.h3, () => c().toggleHeading({ level: 3 }).run(), "H3")}
      <span className="mx-1 h-5 w-px bg-line" />
      {btn("عريض", state.bold, () => c().toggleBold().run(), <b>B</b>)}
      {btn("مائل", state.italic, () => c().toggleItalic().run(), <i>I</i>)}
      <span className="mx-1 h-5 w-px bg-line" />
      {btn("قائمة نقطية", state.bullet, () => c().toggleBulletList().run(), "•")}
      {btn("قائمة مرقمة", state.ordered, () => c().toggleOrderedList().run(), "1.")}
      {btn("قائمة مهام", state.task, () => c().toggleTaskList().run(), <Icon name="tasks" className="size-4" />)}
      {btn("اقتباس", state.quote, () => c().toggleBlockquote().run(), <Icon name="quote" className="size-4" />)}
      <span className="mx-1 h-5 w-px bg-line" />
      {btn("ربط ملاحظة [[ ]]", false, () => { c().insertContent("[[]]").run(); const p = editor.state.selection.from; editor.commands.setTextSelection(p - 2); }, <Icon name="link" className="size-4" />)}
    </div>
  );
}
