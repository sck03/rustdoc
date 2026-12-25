import { useRef, useState } from "react";
import { Bold, Heading2, Italic, List, ListChecks, Quote } from "lucide-react";
import { IconButton } from "../../ui/Button.tsx";
import { isComposingKey } from "../../ui/keyboardEvent.ts";
import { Field } from "../../ui/primitives/Field.tsx";

const tools = [
  { label: "二级标题", icon: Heading2, marker: "## " },
  { label: "加粗", icon: Bold, marker: "**", shortcut: "b" },
  { label: "斜体", icon: Italic, marker: "_", shortcut: "i" },
  { label: "无序列表", icon: List, marker: "- " },
  { label: "清单", icon: ListChecks, marker: "- [ ] " },
  { label: "引用", icon: Quote, marker: "> " },
];

function formatSelection(input: HTMLTextAreaElement, marker: string) {
  const { value, selectionStart: start, selectionEnd: end } = input;
  const selection = value.slice(start, end);
  if (!marker.endsWith(" ")) {
    const left = start - marker.length, right = end + marker.length;
    const wrapped = left >= 0 && value.startsWith(marker, left) && value.startsWith(marker, end);
    return wrapped
      ? { from: left, to: right, text: selection, cursor: left, length: selection.length }
      : { from: start, to: end, text: marker + selection + marker, cursor: start + marker.length, length: selection.length };
  }

  // Include complete lines, except the next one when a selection ends at its start.
  const from = value.slice(0, start).lastIndexOf("\n") + 1;
  const newline = value.indexOf("\n", selection.endsWith("\n") ? end - 1 : end);
  const to = newline < 0 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const prefix = /^(?:- \[[ xX]\] |[-*+] |#{1,6} |> )/;
  const matches = (line: string) => marker === "- [ ] " ? /^- \[[ xX]\] /.test(line) : line.match(prefix)?.[0] === marker;
  const remove = lines.every(matches);
  const text = lines.map(line => {
    if (!remove && matches(line)) return line;
    return (remove ? "" : marker) + line.replace(prefix, "");
  }).join("\n");
  if (start !== end) return { from, to, text, cursor: from, length: text.length };
  const cursor = Math.max(from + (remove ? 0 : marker.length), start + text.length - (to - from));
  return { from, to, text, cursor, length: 0 };
}

export function NoteMarkdownTools({ body, isNew, onChange }: {
  body: string; isNew: boolean; onChange: (value: string) => void;
}) {
  const editor = useRef<HTMLTextAreaElement>(null);
  const composing = useRef(false);
  const [error, setError] = useState("");
  function apply(marker: string) {
    const input = editor.current;
    if (!input || composing.current) return;
    const { from, to, text, cursor, length } = formatSelection(input, marker);
    input.focus();
    if (input.value.length - (to - from) + text.length > input.maxLength) {
      setError(`添加格式后将超过正文 ${input.maxLength} 字符的限制，请缩短内容。`);
      return;
    }
    input.setRangeText(text, from, to);
    input.setSelectionRange(cursor, cursor + length);
    setError("");
    onChange(input.value);
  }
  return <>
    <div className="note-format" role="group" aria-label="Markdown 格式">
      {tools.map(({ label, marker, icon: Icon, shortcut }) =>
        <IconButton key={marker} label={label} aria-keyshortcuts={shortcut && `Control+${shortcut} Meta+${shortcut}`}
          onMouseDown={event => event.preventDefault()} onClick={() => apply(marker)}>
          <Icon size={17} aria-hidden="true" />
        </IconButton>)}
    </div>
    <Field label="Markdown 正文" error={error}>
      <textarea ref={editor} className="markdown-input" autoFocus={isNew} rows={14} maxLength={12000} value={body}
        onCompositionStart={() => { composing.current = true; }}
        onCompositionEnd={() => { composing.current = false; }}
        onChange={event => { setError(""); onChange(event.target.value); }}
        onKeyDown={event => {
          if (isComposingKey(event.nativeEvent) || !(event.ctrlKey || event.metaKey) || event.altKey || event.shiftKey) return;
          const tool = tools.find(item => item.shortcut === event.key.toLowerCase());
          if (tool) { event.preventDefault(); apply(tool.marker); }
        }} />
    </Field>
  </>;
}
