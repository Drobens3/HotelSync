"use client";

import { OctagonX, Play } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export function EmergencyStopButton({ paused, canManage, onChange }: { paused: boolean; canManage: boolean; onChange: () => void }) {
  const { propertyId } = useSession();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const submit = async () => {
    setBusy(true);
    try {
      await api("/agents/emergency-stop", { method: "POST", body: { paused: !paused }, property: propertyId! });
      toast.success(paused ? "AI agents resumed" : "All AI agents paused");
      onChange();
      setOpen(false);
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant={paused ? "outline" : "destructive"} size="sm" disabled={!canManage} onClick={() => setOpen(true)}>
        {paused ? <Play /> : <OctagonX />}
        {paused ? "Resume agents" : "Emergency stop"}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{paused ? "Resume all AI agents?" : "Stop all AI agents?"}</DialogTitle>
            <DialogDescription>
              {paused
                ? "Enabled agents at this property will be allowed to execute tasks again."
                : "Every agent at this property is paused immediately. Queued tasks will not execute until you resume. Hotel operations continue manually."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button variant={paused ? "default" : "destructive"} onClick={submit} disabled={busy}>
              {paused ? "Resume agents" : "Stop all agents"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
