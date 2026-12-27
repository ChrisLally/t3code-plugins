import { createContext } from "react";

export const SourceTreeContext = createContext<{
  open: boolean;
  toggle: () => void;
  browse: ((folder: string) => void) | undefined;
} | null>(null);
