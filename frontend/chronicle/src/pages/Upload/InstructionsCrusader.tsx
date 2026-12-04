/** Native Crusader logging, with optional companion metadata enrichment. */
export function InstructionsCrusader() {
  const code = "bg-muted px-1.5 py-0.5 rounded text-xs break-all";
  return (
    <div>
      <h3 className="font-medium mb-2">Crusader 2.5.3</h3>
      <ol className="list-decimal list-inside space-y-3 text-muted-foreground">
        <li>
          Type <code className={code}>/combatlog</code> before the run to start logging.
          Advanced Combat Logging is not required for the tested Crusader format.
        </li>
        <li>
          After the run, upload the combat log from <code className={code}>&lt;WoW Folder&gt;/Logs/</code>.
        </li>
        <li>Delete the file after uploading.</li>
      </ol>
      <p className="mt-3 text-muted-foreground">
        Native combat events do not require an addon. Upload processing currently needs a realm header
        from a compatible ChronicleCompanion addon because native logs do not identify the realm.
        Companion metadata, when present, also supplies the realm clock and player details.
      </p>
    </div>
  );
}
