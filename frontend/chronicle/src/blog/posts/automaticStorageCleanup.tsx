import type { BlogPostDefinition } from "../blogRegistry";
import { ShortPost } from "./ShortPost";

export function AutomaticStorageCleanupPost({ post }: { post: BlogPostDefinition }) {
  return (
    <ShortPost post={post}>
      <p>
        Automatic storage cleanup is now enabled for every Chronicle account, including accounts that previously
        had it turned off. It makes room for new uploads without removing your parsed reports.
      </p>

      <h2>What gets cleaned up?</h2>
      <p>
        When a new upload would exceed your storage limit, Chronicle deletes the oldest unpinned raw log files
        that have finished parsing to make room. Enabling the setting does not immediately delete files.
      </p>
      <p>
        <strong>Your parsed reports stay available.</strong> You can still view and share them. The deleted raw
        files can no longer be downloaded or reprocessed, so keep a separate copy of any original log you need.
      </p>

      <h2>Pin logs you want to keep</h2>
      <p>
        Open <a href="/account/storage">Settings → Storage</a> and use the pin button next to a raw log to protect
        it from automatic cleanup. Pinned logs still count toward your storage limit. If cleanup cannot free
        enough space, you will need to free up storage or increase your limit before uploading.
      </p>

      <h2>How to turn it off</h2>
      <ol>
        <li>Open <a href="/account/storage">Settings → Storage</a>.</li>
        <li>Turn off <strong>Automatically prevent storage from filling up</strong>.</li>
      </ol>
      <p>
        You can change this setting at any time. With cleanup off, uploads that would exceed your limit are
        blocked until you free up space or increase your limit. Turning it off does not restore raw files
        that have already been deleted.
      </p>
    </ShortPost>
  );
}
