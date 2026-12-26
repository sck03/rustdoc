import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import type { ApiUserDto, ExportDocManagerApiClient } from "../../api/index.ts";
import { readApiError } from "../../ui/formUtils.ts";

export function NoteImage({ client, user, noteId, source, alt }: {
  client: ExportDocManagerApiClient; user: ApiUserDto; noteId: number; source?: string; alt?: string;
}) {
  const ref = useRef<HTMLSpanElement>(null), [visible, setVisible] = useState(false), [height,setHeight]=useState(0);
  const digest = /^personal-image:([a-f0-9]{64})$/.exec(source ?? "")?.[1];
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(entries => setVisible(entries.some(entry=>entry.isIntersecting)),{rootMargin:"256px"});
    observer.observe(ref.current); return () => observer.disconnect();
  }, []);
  return <span className="note-image" ref={ref} style={height?{minHeight:height}:undefined}>
    {!digest ? source?.startsWith("personal-image:pending:")?"图片保存结果待核对":"请将图片上传到笔记" : visible ? <LoadedImage key={`${noteId}:${digest}`} client={client} user={user} noteId={noteId} digest={digest} alt={alt}
      loaded={()=>setHeight(ref.current?.getBoundingClientRect().height??0)}/> : alt??"笔记图片"}
  </span>;
}

function LoadedImage({client,user,noteId,digest,alt,loaded}:{client:ExportDocManagerApiClient;user:ApiUserDto;noteId:number;digest:string;alt?:string;loaded:()=>void}) {
  const [image,setImage]=useState<{url:string;blob:Blob}|null>(null);
  const query = useQuery({ queryKey: ["personal", user.id, user.contextId, user.permissionSchemeVersion, "image", noteId, digest],
    enabled: Boolean(noteId), gcTime: 0, staleTime: Infinity,
    queryFn: ({ signal }) => client.downloadPersonalImage({ id: noteId, digest: digest! }, { signal, maxBlobBytes: 5 * 1024 * 1024 }) });
  useEffect(() => {
    if (!query.data) { setImage(null); return; }
    const value = URL.createObjectURL(query.data); setImage({url:value,blob:query.data});
    return () => URL.revokeObjectURL(value);
  }, [query.data]);
  return query.isError?readApiError(query.error):image?.blob===query.data&&image?
    <img src={image.url} alt={alt??"笔记图片"} loading="lazy" decoding="async" onLoad={loaded}/> : "正在读取图片";
}
