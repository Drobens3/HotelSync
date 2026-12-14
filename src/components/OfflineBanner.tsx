import { WifiOff } from "lucide-react";
import { useOnlineStatus } from "../pwa/useOnlineStatus";

/** Shown only while the browser reports no connection. Mount once, near the top of the shell. */
export function OfflineBanner() {
  const online = useOnlineStatus();
  if (online) return null;
  return (
    <div role="status" className="flex items-center gap-2 border-b border-line bg-warn-bg px-4 py-2 text-sm font-medium text-warn-fg">
      <WifiOff className="size-4 shrink-0" aria-hidden="true" />
      <span>You're offline — showing cached pages; changes can't be saved</span>
    </div>
  );
}

export default OfflineBanner;
