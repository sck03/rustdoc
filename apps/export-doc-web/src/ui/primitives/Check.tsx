import type { ComponentProps, ReactNode } from "react";

export function Check({children, className = "", ...props}: Omit<ComponentProps<"input">,"type"> & {children:ReactNode}) {
  return <label className={`check-control ${className}`}><input {...props} type="checkbox"/><span>{children}</span></label>;
}
