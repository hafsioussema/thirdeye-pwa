import * as React from "react";

/** Free a texture or geometry once it is replaced or the scene goes away. */
export function useDispose(value: { dispose: () => void }) {
  React.useEffect(() => () => value.dispose(), [value]);
}
