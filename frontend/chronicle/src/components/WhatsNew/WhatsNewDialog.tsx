import { ArrowRight, ShieldCheck } from "lucide-react";
import { Link } from "react-router-dom";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { iconUrl } from "@/config/iconUrl";
import { whatsNewLink } from "./trackedLinks";

interface WhatsNewDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const HIGHLIGHTS = [
  "Automatic storage cleanup is now enabled for every account, including accounts that previously had it turned off.",
  "When a new upload would exceed your storage limit, Chronicle deletes the oldest unpinned raw files that have finished parsing to make room.",
  "Parsed reports stay available. Deleted raw files can no longer be downloaded or reprocessed, so pin any raw log you need to keep.",
];

export function WhatsNewDialog({ open, onOpenChange }: WhatsNewDialogProps) {
  const close = () => onOpenChange(false);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="w-[calc(100%-2rem)] max-w-[480px] max-h-[calc(100dvh-2rem)] gap-0 overflow-y-auto styled-scrollbar rounded-md border border-[#5c6670] bg-[linear-gradient(180deg,rgba(10,16,28,0.98),rgba(6,8,16,0.98))] p-0 shadow-[0_24px_60px_rgba(0,0,0,0.7)] sm:max-w-[480px]">
        <div className="grid grid-cols-[56px_minmax(0,1fr)] items-center gap-4 px-6 pt-[22px]">
          <img
            src={iconUrl("inv_shield_04")}
            alt=""
            width={56}
            height={56}
            className="h-14 w-14 rounded border-2 border-quality-uncommon bg-[#08101c]"
          />
          <div className="flex flex-col gap-1">
            <span className="font-mono text-xs font-semibold uppercase tracking-[0.2em] text-quality-uncommon">
              Storage update
            </span>
            <DialogTitle className="font-wow text-[28px] font-normal leading-tight text-quality-uncommon">
              Room for your next raid
            </DialogTitle>
          </div>
        </div>

        <div className="flex flex-col gap-1 px-6 pb-6 pt-4 text-sm leading-relaxed">
          <div className="flex items-center gap-3 rounded border border-quality-uncommon/30 bg-black/35 p-3 shadow-inner">
            <ShieldCheck className="h-6 w-6 shrink-0 text-quality-uncommon" aria-hidden />
            <p className="text-sm font-semibold text-foreground">Automatically prevent storage from filling up</p>
          </div>

          <DialogDescription asChild className="mt-4 max-w-[400px] text-[15px] leading-relaxed text-foreground [text-wrap:pretty]">
            <ul>
              {HIGHLIGHTS.map((text) => (
                <li key={text} className="grid grid-cols-[14px_minmax(0,1fr)] gap-2.5">
                  <span aria-hidden className="text-[10px] leading-6 text-quality-uncommon">◆</span>
                  <span>{text}</span>
                </li>
              ))}
            </ul>
          </DialogDescription>

          <div className="mt-4 rounded border border-white/10 bg-white/5 p-3">
            <h3 className="font-semibold text-foreground">Prefer to manage storage yourself?</h3>
            <p className="mt-1 text-muted-foreground">
              Go to Settings → Storage and turn off &ldquo;Automatically prevent storage from filling up&rdquo;.
              You can change this at any time. With cleanup off, uploads that exceed your limit are blocked until you free up space or increase your limit.
            </p>
          </div>

          <div className="mt-5 flex flex-wrap items-center gap-5">
            <Link
              to="/account/storage"
              onClick={close}
              className="inline-flex items-center gap-2 rounded border border-quality-uncommon/80 bg-[linear-gradient(180deg,#247a19,#164510)] px-[18px] py-2.5 text-sm font-semibold text-white transition-[filter] hover:brightness-110"
            >
              Manage storage
              <ArrowRight className="h-4 w-4" />
            </Link>
            {/* Blog routes mount a separate app entry, so these links must reload the document. */}
            <a
              href={whatsNewLink("/blog/automatic-storage-cleanup", "whats_new_primary", "automatic_storage_cleanup")}
              onClick={close}
              className="text-sm text-quality-uncommon transition-colors hover:text-foreground"
            >
              Read about automatic cleanup
            </a>
            <a
              href={whatsNewLink("/blog", "whats_new_archive", "automatic_storage_cleanup")}
              onClick={close}
              className="text-sm text-muted-foreground transition-colors hover:text-foreground"
            >
              View all Chronicle updates
            </a>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
