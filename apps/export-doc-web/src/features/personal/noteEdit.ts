/** Undo the submitted insertion without overwriting edits made while it was pending. */
export function restoreSubmittedEdit(current: string, before: string, submitted: string) {
  let start=0,end=0;
  while(start<before.length&&start<submitted.length&&before[start]===submitted[start])start++;
  while(end<before.length-start&&end<submitted.length-start&&before[before.length-1-end]===submitted[submitted.length-1-end])end++;
  const inserted=submitted.slice(start,submitted.length-end),removed=before.slice(start,before.length-end);
  const position=inserted?current.indexOf(inserted):-1;
  return position<0?current:current.slice(0,position)+removed+current.slice(position+inserted.length);
}
