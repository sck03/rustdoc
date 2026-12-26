import { CollapsibleSection } from "../../ui/primitives/Card.tsx";

export function NoteOutline({ body }: { body: string }) {
  let fence="";
  const headings=body.split("\n").flatMap((line,index,lines)=>{
    const block=/^\s*(`{3,}|~{3,})/.exec(line);
    if(block){fence=fence?"":block[1][0];return [];}
    if(fence)return [];
    const match=/^ {0,3}(#{1,6})\s+(.+?)(?:\s+#+)?$/.exec(line);
    const setext=index+1<lines.length&&/^ {0,3}(?:=+|-+)\s*$/.test(lines[index+1])&&line.trim();
    if(!match&&!setext)return [];
    return [{line:index+1,level:match?match[1].length:lines[index+1].trim()[0]==="="?1:2,title:(match?match[2]:line.trim()).replace(/[*_`]/g,"")}];
  });
  if(!headings.length)return null;
  return <CollapsibleSection title="目录"><nav className="note-outline" aria-label="笔记目录">{headings.map(heading=><button type="button" className="text-button" key={heading.line}
    data-level={heading.level} onClick={()=>document.getElementById(`note-heading-${heading.line}`)?.scrollIntoView({behavior:"smooth",block:"start"})}>{heading.title}</button>)}</nav></CollapsibleSection>;
}
