import { useEffect, useState } from "react";
import { applyUpdate, onUpdateAvailable } from "../pwa/register";
import { Button } from "./ui";

/** "A new version is available" prompt. Mount once in the shell; renders nothing until the service worker has an update. */
export function UpdateToast() {
  const [available, setAvailable] = useState(false);
  useEffect(() => onUpdateAvailable(() => setAvailable(true)), []);
  if (!available) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-3 bottom-3 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-line bg-surface p-3 shadow-lg"
    >
      <span className="text-sm font-medium">A new version is available</span>
      <span className="flex gap-2">
        <Button variant="ghost" onClick={() => setAvailable(false)}>
          Later
        </Button>
        <Button onClick={applyUpdate}>Reload</Button>
      </span>
    </div>
  );
}

export default UpdateToast;
