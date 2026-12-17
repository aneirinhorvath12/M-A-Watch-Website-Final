"use client";
import { useEffect, useRef, useState } from "react";
import { EditorState, NodeSelection, TextSelection, type Command } from "prosemirror-state";
import { EditorView } from "prosemirror-view";
import { keymap } from "prosemirror-keymap";
import { baseKeymap, setBlockType, toggleMark } from "prosemirror-commands";
import { history, undo, redo, undoDepth, redoDepth } from "prosemirror-history";
import { wrapInList, splitListItem, liftListItem } from "prosemirror-schema-list";
import { Bold, Italic, Link2, List, ListOrdered, Undo2, Redo2, ImagePlus, Table2, ChevronDown, Check, ListTree, type LucideIcon } from "lucide-react";
import { isSafeArticleUrl } from "@/lib/article-block-validation";
import type { ArticleBlock } from "@/lib/publications/types";
import { editorDocument, articleBlocks, editorNode, reportSchema as schema, stableIds, type InsertBlock } from "@/lib/publications/editor-document";
import { ObjectDialog, ReportDialog } from "./ReportDialog";
import styles from "./report-studio.module.css";
import "prosemirror-view/style/prosemirror.css";

type ObjectEdit = { block: InsertBlock; pos?: number; file?: File };
type WriterProps = {
  initial: ArticleBlock[]; id: string; change: (blocks: ArticleBlock[]) => void;
  onSave: () => void; onOutline: () => void;
  connect: (jump: (id: string, edit?: boolean) => void) => void;
};

function switchList(ordered: boolean): Command {
  return (state, dispatch) => {
    const { $from } = state.selection;
    if ($from.depth >= 3 && $from.node(1).type === schema.nodes.list) {
      const attrs = $from.node(1).attrs;
      if (attrs.ordered === ordered) return liftListItem(schema.nodes.list_item)(state, dispatch);
      dispatch?.(state.tr.setNodeMarkup($from.before(1), undefined, { ...attrs, ordered }));
      return true;
    }
    return wrapInList(schema.nodes.list, { ordered })(state, dispatch);
  };
}

function newImage(): InsertBlock {
  return { id: crypto.randomUUID(), type:"image", src:"", alt:"", width:1, height:1 };
}

export function ReportWriter({ initial, id, change, onSave, onOutline, connect }: WriterProps) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const [state, setState] = useState<EditorState | null>(null);
  const [edit, open] = useState<ObjectEdit | null>(null);
  const [link, setLink] = useState<string | null>(null);
  const [more, showMore] = useState(false);
  const [credit, setCredit] = useState<string | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const keys = keymap({
      "Mod-b": toggleMark(schema.marks.bold), "Mod-i": toggleMark(schema.marks.italic),
      "Mod-z": undo, "Mod-y": redo, "Mod-Shift-z": redo,
      "Mod-s": () => { onSave(); return true; },
      "Mod-k": s => { setLink(s.selection.$from.marks().find(m=>m.type===schema.marks.link)?.attrs.href ?? ""); return true; },
      Enter: splitListItem(schema.nodes.list_item),
      "Shift-Tab": liftListItem(schema.nodes.list_item),
    });
    const editor = new EditorView(host.current, {
      state: EditorState.create({ doc:editorDocument(initial), plugins:[stableIds, history(), keys, keymap(baseKeymap)] }),
      attributes: { role:"textbox", "aria-label":"Report text", "aria-multiline":"true", spellcheck:"true" },
      scrollMargin: { top:140, bottom:60, left:0, right:0 },
      dispatchTransaction(this: EditorView, tr) {
        const next = this.state.apply(tr);
        this.updateState(next);
        setState(next);
        if (tr.docChanged) change(articleBlocks(next.doc));
      },
      handleClickOn(_view, _pos, node, pos) {
        if (node.type.name !== "object" || node.attrs.block.type === "divider") return false;
        open({ block: { ...node.attrs.block, id:node.attrs.id }, pos });
        return true;
      },
      handlePaste(_, e) {
        const file = e.clipboardData?.files[0];
        if (!file?.type.startsWith("image/")) return false;
        open({block:newImage(), file}); return true;
      },
      handleDrop(v,e) {
        const file = e.dataTransfer?.files[0];
        if (!file?.type.startsWith("image/")) return false;
        const at = v.posAtCoords({left:e.clientX,top:e.clientY});
        if (at) v.dispatch(v.state.tr.setSelection(TextSelection.near(v.state.doc.resolve(at.pos))));
        open({block:newImage(),file}); return true;
      },
    });
    view.current = editor;
    connect((key, editImage) => {
      editor.state.doc.forEach((node,pos)=>{
        const target = node.attrs.block?.type === "references" ? node.attrs.id + "-title" : node.attrs.id;
        if (target !== key) return;
        const dom = editor.nodeDOM(pos);
        if (dom instanceof HTMLElement) dom.scrollIntoView({block:"center"});
        if (node.type.name === "object") {
          if (editImage) open({block:{...node.attrs.block,id:key},pos});
          else editor.dispatch(editor.state.tr.setSelection(NodeSelection.create(editor.state.doc,pos)));
        } else {
          editor.dispatch(editor.state.tr.setSelection(TextSelection.near(editor.state.doc.resolve(pos+1))));
          editor.focus();
        }
      });
    });
    const frame = requestAnimationFrame(()=>setState(editor.state));
    return () => { cancelAnimationFrame(frame); editor.destroy(); view.current = null; };
  }, [initial, change, onSave, connect]);

  function run(command: Command) {
    const v = view.current;
    if (!v) return;
    command(v.state, v.dispatch, v);
    v.focus();
    showMore(false);
  }
  const parent = state?.selection.$from.parent;
  const kind = parent?.type.name;
  const format = kind==="heading" ? String(parent?.attrs.level) : kind==="quote" ? "quote" : "paragraph";
  function active(mark: "italic" | "bold" | "link") {
    if (!state) return false;
    const { from, to, empty, $from } = state.selection;
    return empty ? !!schema.marks[mark].isInSet(state.storedMarks ?? $from.marks()) : state.doc.rangeHasMark(from,to,schema.marks[mark]);
  }
  function tool(label:string, Icon:LucideIcon, action:()=>void, pressed?:boolean, disabled=false) {
    return <button type="button" title={label} aria-label={label} disabled={disabled} aria-pressed={pressed}
      onMouseDown={e=>e.preventDefault()} onClick={action}><Icon size={17} strokeWidth={1.9}/></button>;
  }
  function setAttrs(attrs:Record<string,unknown>) {
    run((s,dispatch)=>{
      if (!s.selection.$from.depth) return false;
      dispatch?.(s.tr.setNodeMarkup(s.selection.$from.before(),undefined,{...s.selection.$from.parent.attrs,...attrs}));
      return true;
    });
  }
  const list = state?.selection.$from.depth && state.selection.$from.node(1).type.name==="list" ? state.selection.$from.node(1) : null;
  const insert = (block:InsertBlock) => { showMore(false); open({block}); };
  return <>
    <div className={styles.tools} role="group" aria-label="Formatting">
      {tool("Contents",ListTree,onOutline)}
      <i />
      {tool("Undo",Undo2,()=>run(undo),undefined,!state||!undoDepth(state))}
      {tool("Redo",Redo2,()=>run(redo),undefined,!state||!redoDepth(state))}
      <i/>
      <select aria-label="Text style" value={format} disabled={!!list} onChange={e=>{
        const style=e.target.value;
        run(setBlockType(style==="paragraph"||style==="quote" ? schema.nodes[style] : schema.nodes.heading,
          { id:parent?.attrs.id, level:Number(style) || 2 }));
      }}>
        <option value="2">Title 1</option>
        <option value="3">Title 2</option>
        <option value="4">Title 3</option>
        <option value="paragraph">Body</option>
        <option value="quote">Quote</option>
      </select>
      {tool("Bold", Bold,()=>run(toggleMark(schema.marks.bold)),active("bold"))}
      {tool("Italic",Italic,()=>run(toggleMark(schema.marks.italic)),active("italic"))}
      {tool("Link",Link2,()=>setLink(state?.selection.$from.marks().find(m=>m.type===schema.marks.link)?.attrs.href ?? ""),active("link"))}
      <i/>
      {tool("Bulleted list",List,()=>run(switchList(false)),!!list&&!list.attrs.ordered)}
      {tool("Numbered list",ListOrdered,()=>run(switchList(true)),!!list&&!!list.attrs.ordered)}
      {tool("Insert image",ImagePlus,()=>insert(newImage()))}
      {tool("Insert table",Table2,()=>insert({type:"table",id:crypto.randomUUID(),headers:["",""],rows:[["",""],["",""]]}))}
      <button type="button" aria-expanded={more} onClick={()=>showMore(!more)}>More <ChevronDown size={14}/></button>
    </div>
    {more && <div className={styles.extra}>
      {kind==="heading" && <button onClick={()=>setAttrs({omitFromContents:!parent?.attrs.omitFromContents})}>
        {parent?.attrs.omitFromContents ? "Show in contents" : "Hide from contents"}</button>}
      {kind==="quote" && <button onClick={()=>setCredit(parent?.attrs.attribution??"")}>Quote credit</button>}
      <button onClick={()=>insert({type:"references",id:crypto.randomUUID(),entries:[{label:"1",title:""}]})}>Add references</button>
      <button onClick={()=>run((s,d)=>{ d?.(s.tr.replaceSelectionWith(editorNode({type:"divider",id:crypto.randomUUID()}))); return true; })}>Insert divider</button>
    </div>}
    <div ref={host} className={styles.document} />
    {edit && <ObjectDialog block={edit.block} publicationId={id} file={edit.file} close={()=>open(null)}
      remove={edit.pos===undefined?undefined:()=>{const pos=edit.pos!;run((s,d)=>{d?.(s.tr.delete(pos,pos+1));return true;});open(null);}}
      save={block=>{run((s,d)=>{const node=editorNode(block);d?.((edit.pos===undefined?s.tr.replaceSelectionWith(node):s.tr.replaceWith(edit.pos,edit.pos+1,node)).scrollIntoView());return true;});open(null);}} />}
    {credit!==null && <ReportDialog title="Quote credit" close={()=>setCredit(null)}><form className={styles.fields} onSubmit={e=>{e.preventDefault();setAttrs({attribution:credit});setCredit(null);}}>
      <label>Source<input value={credit} onChange={e=>setCredit(e.target.value)}/></label><button className={styles.primary}>Apply</button>
    </form></ReportDialog>}
    {link!==null && <ReportDialog title="Link" close={()=>{setLink(null);setError("");}}><form className={styles.fields} onSubmit={e=>{
      e.preventDefault();
      const href = link.trim();
      if (href && !isSafeArticleUrl(href)) { setError("Enter a full web address starting with https://"); return; }
      run((s,d)=>{
        let {from,to}=s.selection;
        const start=s.selection.$from;
        if (from===to && active("link")) {
          from=start.start(); to=from;
          start.parent.forEach((n,offset)=>{
            const left=start.start()+offset;
            if (schema.marks.link.isInSet(n.marks) && left<=s.selection.from && left+n.nodeSize>=s.selection.from) {
              from=left;to=left+n.nodeSize;
            }
          });
        }
        const tr=s.tr;
        if (from===to && href) { tr.insertText(href,from);to=from+href.length; }
        tr.removeMark(from,to,schema.marks.link);
        if(href) tr.addMark(from,to,schema.mark("link",{href}));
        d?.(tr);return true;
      });
      setError("");setLink(null);
    }}>
      <label>Web address<input placeholder="https://" value={link} onChange={e=>setLink(e.target.value)} /></label>
      {error && <p role="alert">{error}</p>}
      <button className={styles.primary}><Check size={16}/>{link.trim() ? "Apply link" : "Remove link"}</button>
    </form></ReportDialog>}
  </>;
}
