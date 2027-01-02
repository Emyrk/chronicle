import { useState, useMemo, useCallback, useRef } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { Upload as UploadIcon, FileText, Info, LogIn, AlertCircle, CheckCircle, FolderOpen, AlertTriangle, ArrowRight, Plus, X } from "lucide-react";
import { compressFile } from "@/api/compress";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/Card/Card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/Alert/Alert";
import { Switch } from "@/components/ui/Switch/Switch";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import { formatBytes } from "@/lib/format";
import { rootUploadsDisabledForSite, uploadsDisabledForSite, useAuthorizationCheck, useSiteConfig, useFlavors } from "@/api/queries";
import {
  serverCapabilities,
  hasExplicitServerCapabilities,
  LOG_FORMAT_OPTIONS,
} from "@/config/serverCapabilities";
import { InstructionsSuperwow } from "./InstructionsSuperwow";
import { InstructionsWotlk } from "./InstructionsWotlk";
import { InstructionsChronicleCompanion } from "./InstructionsChronicleCompanion";
import { InstructionsForever } from "./InstructionsForever";
import { InstructionsCrusader } from "./InstructionsCrusader";
import type { RawLogCleanup } from "@/api/typesGenerated";
import { RawLogCleanupSummary } from "./RawLogCleanupSummary";
import { RootCommunityUploadPrompt } from "@/components/RootCommunityContext/RootCommunityContext";
import { MultiUpload } from "./MultiUpload";
import { VisibilityPicker } from "./VisibilityPicker";

/** Reusable file drop zone — supports click-to-browse and drag-and-drop. */
function FileDropZone({
  file,
  accept,
  onFile,
  label,
  hint = ".txt or .gz, compressed in your browser before upload",
}: {
  file: File | null;
  accept: string;
  onFile: (file: File) => void;
  label: string;
  hint?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const dragCounter = useRef(0);

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current++;
    if (e.dataTransfer.items.length > 0) setDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragCounter.current--;
    if (dragCounter.current === 0) setDragging(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragging(false);
    dragCounter.current = 0;
    const dropped = e.dataTransfer.files[0];
    if (dropped) onFile(dropped);
  };

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragLeave={handleDragLeave}
      onDragOver={handleDragOver}
      onDrop={handleDrop}
      onClick={() => inputRef.current?.click()}
      className={`border-2 border-dashed rounded-lg cursor-pointer transition-colors ${
        dragging
          ? "border-primary bg-primary/5"
          : file
            ? "border-primary/50 bg-primary/5 hover:border-primary"
            : "hover:border-primary hover:bg-muted/30"
      } ${file ? "p-4" : "px-6 py-10 text-center"}`}
    >
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = "";
        }}
        className="hidden"
      />
      {file ? (
        <div className="flex items-center gap-3 text-left">
          <FileText className="h-8 w-8 shrink-0 text-primary" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{file.name}</p>
            <p className="text-xs text-muted-foreground">{formatBytes(file.size)}</p>
          </div>
          <span className="shrink-0 text-xs text-muted-foreground">Click or drop to replace</span>
        </div>
      ) : (
        <div className="space-y-2">
          <UploadIcon className={`h-10 w-10 mx-auto ${dragging ? "text-primary" : "text-muted-foreground"}`} />
          <p className="text-sm font-medium">{dragging ? "Drop to select" : label}</p>
          <p className="text-xs text-muted-foreground">{hint}</p>
        </div>
      )}
    </div>
  );
}

export interface UploadViewProps {
  isAuthenticated: boolean;
  authLoading: boolean;
  hasUploadPermission: boolean;
  hasAdminLogs: boolean;
  canMarkUnlisted: boolean;
  /** Billing is on and the uploader can't unlist yet: point them at the Revered tier. */
  showUnlistedUpsell?: boolean;
  combatLog: File | null;
  rawCombatLog: File | null;
  sidekickStorage: File | null;
  foreverEvents: File | null;
  uploading: boolean;
  uploadProgress: number;
  error: { message: string; call_to_action?: string; detail?: string; link?: string; link_text?: string; cleanup?: RawLogCleanup } | null;
  success: { message: string; logId: string; cleanup?: RawLogCleanup } | null;
  onFileDrop: (file: File, type: "combat" | "raw" | "sidekick" | "forever") => void;
  onUpload: () => void;
  useV2Upload: boolean;
  onToggleV2Upload: (checked: boolean) => void;
  showLegacy: boolean;
  flavorOverride: string;
  onFlavorOverrideChange: (value: string) => void;
  /** Resolved format for display: admin pick → user pick → default. */
  effectiveFormat: string;
  /** Whether the site config has finished loading. */
  configLoaded: boolean;
  /** All known flavor tags from the server. */
  flavorTags: string[];
  /** Default flavor tags of the tenant's resolved dataset. */
  octo?: boolean;
  datasetFlavor: readonly string[];
  /** Format options available to the user. */
  availableFormats: { value: string; label: string }[];
  /** User's currently selected format (may be empty = use default). */
  selectedFormat: string;
  /** Callback when the user picks a format. */
  onFormatSelect: (value: string) => void;
  unlistedLog: boolean;
  onUnlistedLogChange: (value: boolean) => void;
}

export function UploadView({
  isAuthenticated,
  authLoading,
  hasUploadPermission,
  hasAdminLogs,
  canMarkUnlisted,
  showUnlistedUpsell,
  combatLog,
  rawCombatLog,
  sidekickStorage,
  foreverEvents,
  uploading,
  uploadProgress,
  error,
  success,
  onFileDrop,
  onUpload,
  useV2Upload,
  onToggleV2Upload,
  showLegacy,
  flavorOverride,
  onFlavorOverrideChange,
  effectiveFormat,
  flavorTags,
  octo = false,
  datasetFlavor,
  availableFormats,
  selectedFormat,
  onFormatSelect,
  configLoaded,
  unlistedLog,
  onUnlistedLogChange,
}: UploadViewProps) {
  // Label for the "Default" format option, so users can see what default means.
  const formatLabel = (option?: { value: string; label: string }) =>
    octo && option?.value === "v22-cleu" ? "OctoWoW · Forever client" : option?.label;
  const defaultLabel = selectedFormat ? undefined : formatLabel(LOG_FORMAT_OPTIONS.find((o) => o.value === effectiveFormat));
  // Sidekick SavedVariables is a rare, optional attachment; keep it tucked away unless opened or already attached.
  const [sidekickExpanded, setSidekickExpanded] = useState(false);
  const showSidekick = sidekickExpanded || sidekickStorage !== null;
  const [foreverExpanded, setForeverExpanded] = useState(false);
  const showForever = foreverExpanded || foreverEvents !== null;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 sm:p-8 space-y-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold">Upload Raid Logs</h1>
          <p className="text-muted-foreground mt-2">
            Upload a combat log to analyze your raid's performance.
          </p>
        </div>
        {isAuthenticated && (
          <Link to="/logs" className="shrink-0">
            <Button variant="outline">
              <FolderOpen className="h-4 w-4 mr-2" />
              View My Logs
            </Button>
          </Link>
        )}
      </div>

      {/* Permission Warning */}
      {isAuthenticated && !hasUploadPermission && (
        <Alert className="border-yellow-500/50 bg-yellow-500/10 text-yellow-200 [&>svg]:text-yellow-500">
          <AlertTriangle className="h-4 w-4" />
          <AlertTitle className="text-yellow-200">Upload Access Required</AlertTitle>
          <AlertDescription className="text-yellow-200/80">
            You don't have permission to upload logs yet. Try force reloading the page. If the error persists, contact Chronicle on Discord.
          </AlertDescription>
        </Alert>
      )}

      {/* Auth Check */}
      {!authLoading && !isAuthenticated ? (
        <Card className="p-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <div>
              <h2 className="font-semibold text-lg">Authentication Required</h2>
              <p className="text-muted-foreground mt-1">
                You must be logged in to upload raid logs.
              </p>
            </div>
            <Link to="/login?from=/upload">
              <Button>
                <LogIn className="h-4 w-4 mr-2" />
                Sign In
              </Button>
            </Link>
          </div>
        </Card>
      ) : success ? (
        <Card className="p-6">
          <div className="flex flex-col items-center gap-4 text-center">
            <CheckCircle className="h-12 w-12 text-green-500" />
            <div>
              <h2 className="font-semibold text-lg">Upload Successful</h2>
              <p className="text-muted-foreground mt-1">{success.message}</p>
            </div>
            <RawLogCleanupSummary cleanup={success.cleanup} />
            <Link to={`/logs/${success.logId}`}>
              <Button>
                View Upload
              </Button>
            </Link>
          </div>
        </Card>
      ) : (
        <>
          {error && (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertTitle>Upload Failed</AlertTitle>
              <AlertDescription>
                {error.message}
                <RawLogCleanupSummary cleanup={error.cleanup} />
                {error.call_to_action && (
                  <p className="mt-2 text-sm">{error.call_to_action}</p>
                )}
                {error.link && (
                  <Link to={error.link} className="mt-3 inline-block">
                    <Button variant="outline" size="sm" className="bg-background/10 border-current hover:bg-background/20">
                      {error.link_text || "View Details"}
                      <ArrowRight className="h-4 w-4 ml-2" />
                    </Button>
                  </Link>
                )}
                {error.detail && (
                  <pre className="mt-2 font-mono text-xs bg-destructive/10 p-2 rounded whitespace-pre-wrap break-words">
                    {error.detail}
                  </pre>
                )}
              </AlertDescription>
            </Alert>
          )}

          <Card className="p-6">
            {/* File Selection */}
            {useV2Upload ? (
              // V2: Single file upload
              <div className="space-y-3">
                <div>
                  <h2 className="font-semibold">Combat Log</h2>
                  <p className="text-sm text-muted-foreground mt-1">
                    Select your{" "}
                    {effectiveFormat === "1.12a-cc-addon" ? (
                      <code className="break-all">/CustomData/Chronicle_&lt;character_name&gt;.txt</code>
                    ) : (
                      <code className="break-all">/Logs/WoWCombatLog.txt</code>
                    )}{" "}
                    file
                  </p>
                </div>
                <FileDropZone
                  file={combatLog}
                  accept=".txt,.txt.gz,.gz"
                  onFile={(f) => onFileDrop(f, "combat")}
                  label="Click or drag file here"
                />
                {effectiveFormat === "3.3.5a-cc-addon" && (showSidekick ? (
                  <div className="space-y-3 border-t pt-5 mt-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-semibold">Sidekick SavedVariables <span className="font-normal text-muted-foreground">(optional)</span></h2>
                        <p className="text-sm text-muted-foreground mt-1">
                          Attach <code className="break-all">WTF/Account/&lt;ACCOUNT&gt;/SavedVariables/ChronicleSidekickBridgeWoTLK.lua</code> to enrich the log with unit telemetry.
                        </p>
                      </div>
                      {sidekickStorage === null && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-muted-foreground"
                          aria-label="Hide Sidekick SavedVariables"
                          onClick={() => setSidekickExpanded(false)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <FileDropZone
                      file={sidekickStorage}
                      accept=".lua"
                      onFile={(f) => onFileDrop(f, "sidekick")}
                      label="Click or drag SavedVariables file here"
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setSidekickExpanded(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Attach Sidekick SavedVariables
                  </button>
                ))}
                {!octo && effectiveFormat === "v22-cleu" && (showForever ? (
                  <div className="space-y-3 border-t pt-5 mt-5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h2 className="font-semibold">Forever events <span className="font-normal text-muted-foreground">(optional)</span></h2>
                        <p className="text-sm text-muted-foreground mt-1">
                          Attach an optional Forever events JSON file. It is saved with your log for future use, but is not interpreted yet.
                        </p>
                      </div>
                      {foreverEvents === null && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 shrink-0 text-muted-foreground"
                          aria-label="Hide Forever events"
                          onClick={() => setForeverExpanded(false)}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      )}
                    </div>
                    <FileDropZone
                      file={foreverEvents}
                      accept=".json,application/json"
                      onFile={(f) => onFileDrop(f, "forever")}
                      label="Click or drag JSON file here"
                      hint=".json, up to 8 MB. Uploaded unchanged."
                    />
                  </div>
                ) : (
                  <button
                    type="button"
                    className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
                    onClick={() => setForeverExpanded(true)}
                  >
                    <Plus className="h-3.5 w-3.5" />
                    Attach Forever events
                  </button>
                ))}
              </div>
            ) : (
              // V1: Original 2-file upload
              <div className="grid gap-6 md:grid-cols-2">
                <div className="space-y-3">
                  <div>
                    <h2 className="font-semibold">Combat Log</h2>
                    <p className="text-sm text-muted-foreground mt-1">Select your WoWCombatLog.txt file</p>
                  </div>
                  <FileDropZone
                    file={combatLog}
                    accept=".txt,.txt.gz,.gz"
                    onFile={(f) => onFileDrop(f, "combat")}
                    label="Click or drag file here"
                  />
                </div>
                <div className="space-y-3">
                  <div>
                    <h2 className="font-semibold">Raw Combat Log</h2>
                    <p className="text-sm text-muted-foreground mt-1">Select your WoWRawCombatLog.txt</p>
                  </div>
                  <FileDropZone
                    file={rawCombatLog}
                    accept=".txt,.csv,.txt.gz,.gz"
                    onFile={(f) => onFileDrop(f, "raw")}
                    label="Click or drag file here"
                  />
                </div>
              </div>
            )}

            <VisibilityPicker
              unlistedLog={unlistedLog}
              canMarkUnlisted={canMarkUnlisted}
              onChange={onUnlistedLogChange}
              showUnlistedUpsell={showUnlistedUpsell}
            />

            {/* Format selector — visible to everyone when >1 available, or always for admins */}
            {(availableFormats.length > 1 || hasAdminLogs) && (
              <div className="space-y-2">
                <Label htmlFor="format-select" className="text-sm font-medium">
                  Log Format
                </Label>
                <select
                  id="format-select"
                  value={selectedFormat}
                  onChange={(e) => onFormatSelect(e.target.value)}
                  className="block h-9 w-full sm:w-72 px-2 rounded-md border border-input bg-background text-sm focus:outline-none focus:ring-2 focus:ring-ring"
                >
                  <option value="">
                    Default{defaultLabel ? ` (${defaultLabel})` : ""}
                  </option>
                  {(hasAdminLogs ? LOG_FORMAT_OPTIONS : availableFormats).map((opt) => {
                    const isAvailable = availableFormats.some((a) => a.value === opt.value);
                    return (
                      <option key={opt.value} value={opt.value} className={!isAvailable ? "text-muted-foreground" : ""}>
                        {formatLabel(opt)}{!isAvailable ? " (other)" : ""}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            {/* Admin-only flavor override */}
            {hasAdminLogs && (
              <div className="space-y-2">
                <Label className="text-sm font-medium">Flavor</Label>
                <div className="flex flex-wrap gap-2">
                  {flavorTags.map((tag) => {
                    const selected = flavorOverride.split(",").filter(Boolean);
                    const isChecked = selected.includes(tag);
                    return (
                      <label
                        key={tag}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-xs font-mono cursor-pointer select-none transition-colors ${
                          isChecked
                            ? "bg-primary/10 border-primary text-primary"
                            : "bg-background border-input text-muted-foreground hover:border-foreground/30"
                        }`}
                      >
                        <input
                          type="checkbox"
                          className="sr-only"
                          checked={isChecked}
                          onChange={() => {
                            const next = isChecked
                              ? selected.filter((t) => t !== tag)
                              : [...selected, tag];
                            onFlavorOverrideChange(next.join(","));
                          }}
                        />
                        {tag}
                      </label>
                    );
                  })}
                </div>
                {flavorOverride === "" && (
                  <p className="text-[10px] text-muted-foreground">
                    No tags selected — flavor will be resolved from the dataset after realm detection.
                  </p>
                )}
              </div>
            )}

            {/* V2 Upload Toggle - only visible with ?debug=true */}
            {showLegacy && (
              <div className="flex items-center gap-3">
                <Switch
                  id="upload-version"
                  checked={!useV2Upload}
                  onCheckedChange={(checked: boolean) => onToggleV2Upload(!checked)}
                />
                <Label htmlFor="upload-version" className="cursor-pointer">
                  Use legacy upload (two files)
                </Label>
              </div>
            )}

            <div className="border-t pt-4 space-y-3">
              {uploading && (
                <div className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span>Uploading...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="h-2 bg-muted rounded-full overflow-hidden">
                    <div
                      className="h-full bg-primary transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
              <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-between">
                <p className="text-xs text-muted-foreground">
                  {useV2Upload && (
                    <>
                      Uploading as{" "}
                      <span className="font-mono">{effectiveFormat || "server default"}</span>
                      {flavorOverride && (
                        <>
                          {" · "}
                          <span className="font-mono">[{flavorOverride.split(",").join(", ")}]</span>
                        </>
                      )}
                      {" · "}
                    </>
                  )}
                  {unlistedLog ? "Unlisted" : "Public"}
                </p>
                <Button
                  onClick={onUpload}
                  disabled={useV2Upload ? !combatLog || uploading : !combatLog || !rawCombatLog || uploading}
                  className="w-full sm:w-auto"
                >
                  <UploadIcon className="h-4 w-4 mr-2" />
                  {uploading ? "Uploading..." : useV2Upload ? "Upload File" : "Upload Files"}
                </Button>
              </div>
            </div>
          </Card>
        </>
      )}

      {/* Instructions — wait for config to avoid flashing the wrong variant */}
      {configLoaded && (
        <Card className="p-6">
          <div className="flex items-center gap-2">
            <Info className="h-5 w-5 text-muted-foreground" />
            <h2 className="font-semibold">How to Record &amp; Upload</h2>
          </div>

          <div className="space-y-6 text-sm">
            {effectiveFormat === "1.12a-superwow-addon" ? (
              <InstructionsSuperwow />
            ) : effectiveFormat === "crusader_2_5_3_cc" ? (
              <InstructionsCrusader />
            ) : effectiveFormat === "v22-cleu" ? (
              octo ? (
                <p>Upload a WoWCombatLog text file from the Forever client. Each file must contain players from one configured OctoWoW realm.</p>
              ) : <InstructionsForever />
            ) : effectiveFormat === "2.4.3-cc-addon" || effectiveFormat === "3.3.5a-cc-addon" || effectiveFormat === "azerothcore-mod" || effectiveFormat === "hermesproxy_1_14_2_cc" ? (
              <InstructionsWotlk
                tbc={effectiveFormat === "2.4.3-cc-addon"}
                hermesProxy={effectiveFormat === "hermesproxy_1_14_2_cc"}
              />
            ) : (
              <InstructionsChronicleCompanion
                nightmareOfUrsol={effectiveFormat === "1.12a-cc-addon" && datasetFlavor.includes("nightmare-of-ursol")}
              />
            )}
          </div>
        </Card>
      )}
    </div>
  );
}

export function Upload() {
  const { isAuthenticated, isLoading: authLoading } = useAuth();
  
  // Check upload + admin_logs permissions via SpiceDB
  const authzChecks = useMemo(() => ({ 
    upload: "chronicle:chronicle#upload_log",
    adminLogs: "chronicle:chronicle#admin_logs",
    markUnlisted: "chronicle:chronicle#mark_log_unlisted",
  }), []);
  const { data: authz } = useAuthorizationCheck(authzChecks, {
    enabled: isAuthenticated,
  });
  const hasUploadPermission = authz?.upload ?? false;
  const hasAdminLogs = authz?.adminLogs ?? false;
  const canMarkUnlisted = authz?.markUnlisted ?? false;

  const { data: siteConfig, isFetched: configLoaded } = useSiteConfig();
  const { data: flavorTags = [] } = useFlavors();
  const uploadsDisabled = uploadsDisabledForSite(siteConfig) && !hasAdminLogs;
  const rootUploadsDisabled = rootUploadsDisabledForSite(siteConfig) && !hasAdminLogs;
  const showUnlistedUpsell = !!siteConfig?.billing_enabled && !!authz && !canMarkUnlisted;

  // ── Format resolution ──────────────────────────────────────────────
  // Available formats: tenant > site config > all known formats.
  // Default format: tenant > site config > compiled-in server default.
  const tenant = siteConfig?.tenant;
  const availableFormatSource = tenant?.available_formats?.length
    ? tenant.available_formats
    : siteConfig?.available_formats?.length
      ? siteConfig.available_formats
      : LOG_FORMAT_OPTIONS.map((o) => o.value);
  const availableFormats = LOG_FORMAT_OPTIONS.filter((o) => availableFormatSource.includes(o.value));

  const defaultFormat = tenant?.default_format
    ?? siteConfig?.default_format
    ?? (hasExplicitServerCapabilities ? serverCapabilities.defaultFormat : "");

  // User-selected format, persisted to localStorage. Falls back to the
  // resolved default. Reset if the stored value isn't in available list.
  const STORAGE_KEY = "chronicle:upload-format";
  const [selectedFormat, setSelectedFormat] = useState<string>(() => {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ?? "";
  });
  const handleFormatSelect = useCallback((value: string) => {
    setSelectedFormat(value);
    if (value) {
      localStorage.setItem(STORAGE_KEY, value);
    } else {
      localStorage.removeItem(STORAGE_KEY);
    }
  }, []);

  // Effective format: user pick (if in available list) → default.
  const effectiveFormat = (selectedFormat && availableFormats.some((o) => o.value === selectedFormat))
    ? selectedFormat
    : defaultFormat;

  // Admin-only flavor override (sent as query param).
  const [flavorOverride, setFlavorOverride] = useState<string>("");

  const [combatLog, setCombatLog] = useState<File | null>(null);
  const [rawCombatLog, setRawCombatLog] = useState<File | null>(null);
  const [sidekickStorage, setSidekickStorage] = useState<File | null>(null);
  const [foreverEvents, setForeverEvents] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState<{ message: string; call_to_action?: string; detail?: string; link?: string; link_text?: string; cleanup?: RawLogCleanup } | null>(null);
  const [success, setSuccess] = useState<{ message: string; logId: string; cleanup?: RawLogCleanup } | null>(null);
  const [searchParams] = useSearchParams();
  const isMultiple = searchParams.get("multiple") === "true";
  const showLegacy = searchParams.get("debug") === "true";
  const [unlistedLog, setUnlistedLog] = useState(false);
  const [useV2Upload, setUseV2Upload] = useState(true);

  const handleToggleV2Upload = useCallback((checked: boolean) => {
    setUseV2Upload(checked);
    // Clear files when switching modes
    setCombatLog(null);
    setRawCombatLog(null);
    setSidekickStorage(null);
    setForeverEvents(null);
    setError(null);
    setSuccess(null);
  }, []);

  const handleFileDrop = (file: File, type: "combat" | "raw" | "sidekick" | "forever") => {
    if (type === "combat") {
      setCombatLog(file);
    } else if (type === "raw") {
      setRawCombatLog(file);
    } else if (type === "sidekick") {
      setSidekickStorage(file);
    } else {
      setForeverEvents(file);
    }
  };

  const handleUpload = useCallback(async () => {
    // V2 only needs combatLog; V1 needs both
    if (useV2Upload) {
      if (!combatLog) return;
    } else {
      if (!combatLog || !rawCombatLog) return;
    }

    if (effectiveFormat === "3.3.5a-cc-addon" && sidekickStorage && sidekickStorage.size > 8 * 1024 * 1024) {
      setError({ message: "Sidekick SavedVariables file is too large", detail: "Maximum allowed size is 8 MB." });
      return;
    }

    if (effectiveFormat === "v22-cleu" && foreverEvents && foreverEvents.size > 8 * 1024 * 1024) {
      setError({ message: "Forever events file is too large", detail: "Maximum allowed size is 8 MB." });
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setError(null);
    setSuccess(null);

    try {
      const formData = new FormData();

      const isAlreadyGzipped = (file: File) => file.name.endsWith(".gz");

      if (useV2Upload) {
        // V2 upload: single file
        if (isAlreadyGzipped(combatLog)) {
          formData.append("combat_log", combatLog, combatLog.name);
        } else {
          const compressedLog = await compressFile(combatLog);
          formData.append("combat_log", compressedLog, combatLog.name + ".gz");
        }
        if (effectiveFormat === "3.3.5a-cc-addon" && sidekickStorage) {
          formData.append("sidekick_storage", sidekickStorage, sidekickStorage.name);
        }
        if (effectiveFormat === "v22-cleu" && foreverEvents) {
          formData.append("forever_events", foreverEvents, foreverEvents.name);
        }
      } else {
        // V1 upload: two files
        if (isAlreadyGzipped(combatLog)) {
          formData.append("combat_log_1", combatLog, combatLog.name);
        } else {
          const compressedLog = await compressFile(combatLog);
          formData.append("combat_log_1", compressedLog, combatLog.name + ".gz");
        }
        if (isAlreadyGzipped(rawCombatLog!)) {
          formData.append("combat_log_2", rawCombatLog!, rawCombatLog!.name);
        } else {
          const compressedRawLog = await compressFile(rawCombatLog!);
          formData.append("combat_log_2", compressedRawLog, rawCombatLog!.name + ".gz");
        }
      }

      const xhr = new XMLHttpRequest();

      xhr.upload.addEventListener("progress", (e) => {
        if (e.lengthComputable) {
          setUploadProgress(Math.round((e.loaded / e.total) * 100));
        }
      });

      xhr.addEventListener("load", () => {
        setUploading(false);
        if (xhr.status >= 200 && xhr.status < 300) {
          try {
            const data = JSON.parse(xhr.responseText);
            setSuccess({
              message: "Your logs are being processed.",
              logId: data.log_id,
              cleanup: data.cleanup,
            });
          } catch {
            setSuccess({ message: "Upload successful", logId: "" });
          }
        } else {
          try {
            const data = JSON.parse(xhr.responseText);
            // Special handling for 403 - missing role
            if (xhr.status === 403) {
              setError({
                cleanup: data.cleanup,
                message: "You don't have permission to upload logs.",
                call_to_action:
                  "Try force reloading the page. If the error persists, contact Chronicle on discord.",
              });
            } else {
              setError({
                message: data.message || "Upload failed",
                call_to_action:
                  data.call_to_action ||
                  "Try relogging in-game, then upload the logs again.",
                detail: data.detail,
                link: data.link,
                link_text: data.link_text,
                cleanup: data.cleanup,
              });
            }
          } catch {
            if (xhr.status === 403) {
              setError({
                message: "You don't have permission to upload logs.",
                call_to_action:
                   "Try force reloading the page. If the error persists, contact Chronicle on discord.",
              });
            } else {
              setError({
                message: "Upload failed",
                call_to_action: "Try relogging in-game, then upload the logs again.",
              });
            }
          }
        }
      });

      xhr.addEventListener("error", () => {
        setUploading(false);
        setError({
          message: "Upload failed - network error",
          call_to_action: "Check your connection, then try relogging and uploading again.",
        });
      });

      // Use different endpoint based on upload version
      let endpoint = useV2Upload
        ? "/api/v1/raidlogs/logs/upload-v2"
        : "/api/v1/raidlogs/logs/upload";
      const params = new URLSearchParams();
      params.set("unlisted", String(unlistedLog));
      if (useV2Upload) {
        // Send the resolved format and any admin flavor override.
        if (effectiveFormat) params.set("format", effectiveFormat);
        if (flavorOverride) params.set("flavor", flavorOverride);
      }
      endpoint += `?${params.toString()}`;
      xhr.open("POST", endpoint);
      xhr.send(formData);
    } catch (err) {
      setUploading(false);
      setError({
        message: "Failed to compress files before upload",
        detail: err instanceof Error ? err.message : String(err),
      });
    }
  }, [combatLog, rawCombatLog, sidekickStorage, foreverEvents, useV2Upload, effectiveFormat, flavorOverride, unlistedLog]);

  if (isMultiple) {
    return <MultiUpload format={effectiveFormat} unlistedLog={unlistedLog} canMarkUnlisted={canMarkUnlisted} onUnlistedLogChange={setUnlistedLog} showUnlistedUpsell={showUnlistedUpsell} />;
  }

  if (uploadsDisabled) {
    if (rootUploadsDisabled) {
      return (
        <div className="container max-w-5xl mx-auto py-12 px-4">
          <RootCommunityUploadPrompt />
        </div>
      );
    }

    return (
      <div className="container max-w-2xl mx-auto py-12 px-4 text-center">
        <Card className="p-8">
          <AlertCircle className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
          <h2 className="text-xl font-semibold mb-2">Uploads Disabled</h2>
          <p className="text-muted-foreground">
            Client-side uploads are not available.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <UploadView
      isAuthenticated={isAuthenticated}
      authLoading={authLoading}
      hasUploadPermission={hasUploadPermission}
      hasAdminLogs={hasAdminLogs}
      canMarkUnlisted={canMarkUnlisted}
      showUnlistedUpsell={showUnlistedUpsell}
      combatLog={combatLog}
      rawCombatLog={rawCombatLog}
      sidekickStorage={sidekickStorage}
      foreverEvents={foreverEvents}
      uploading={uploading}
      uploadProgress={uploadProgress}
      error={error}
      success={success}
      onFileDrop={handleFileDrop}
      onUpload={handleUpload}
      useV2Upload={useV2Upload}
      onToggleV2Upload={handleToggleV2Upload}
      showLegacy={showLegacy}
      flavorOverride={flavorOverride}
      onFlavorOverrideChange={setFlavorOverride}
      effectiveFormat={effectiveFormat}
      flavorTags={flavorTags}
      octo={tenant?.slug === "octo"}
      datasetFlavor={siteConfig?.dataset_flavor ?? []}
      availableFormats={availableFormats}
      selectedFormat={selectedFormat}
      onFormatSelect={handleFormatSelect}
      configLoaded={configLoaded}
      unlistedLog={unlistedLog}
      onUnlistedLogChange={setUnlistedLog}
    />
  );
}
