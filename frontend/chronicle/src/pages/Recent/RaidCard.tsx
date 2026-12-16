import { useState } from "react";
import { bossEntity, entityAttributes } from "@/components/EntityMenu/entity";
import { guildAttributes } from "@/components/EntityMenu/leaderboardEntities";
import { Link } from "react-router-dom";
import { Box, Clock, Copy, Users, CheckCircle, XCircle, Youtube, Swords } from "lucide-react";
import type { RecentInstance } from "@/api/typesGenerated";
import { getInstanceBackground } from "@/pages/Logs/utils/instanceImages";
import { HeroicBadge } from "@/components/HeroicBadge";
import { isHeroic } from "@/lib/wowUtils";
import { parseColor } from "@/pages/Instance/parseColors";

function formatDuration(ms: number | null): string {
  if (ms === null || ms === 0) return "—";
  const totalSeconds = Math.floor(ms / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  if (hours > 0) {
    return `${hours}h ${minutes}m`;
  }
  return `${minutes}m`;
}

function formatRelativeTime(date: Date): string {
  const now = new Date();
  const diffMs = now.getTime() - date.getTime();
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMins / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMins < 1) return "just now";
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  if (diffDays < 7) return `${diffDays}d ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

interface RaidCardProps {
  instance: RecentInstance;
  instances?: RecentInstance[];
  bossCount?: number;
  /** Average guild parse for this raid; shown as a badge in the top-right corner. */
  parseScore?: number;
  /** Hover text for the parse badge; defaults to the guild-parse wording. */
  parseScoreTitle?: string;
  /** Shows an "Explore in 3D" action on runs with unit positions; the card still links to the run. */
  onExplore?: (instance: RecentInstance) => void;
}

export function RaidCard({ instance, instances, bossCount, parseScore, parseScoreTitle, onExplore }: RaidCardProps) {
  const uploads = instances && instances.length > 0 ? instances : [instance];
  const [activeUploadIndex, setActiveUploadIndex] = useState(0);
  const [imageError, setImageError] = useState(false);
  const [isHovered, setIsHovered] = useState(false);
  const activeInstance = uploads[activeUploadIndex] ?? uploads[0];
  const firstEncounterAt = new Date(activeInstance.first_encounter_time);
  const backgroundImage = getInstanceBackground(activeInstance.name);
  
  const isFullClear = bossCount != null && activeInstance.boss_kills === bossCount;

  // Build instance URL - prefer slug if available
  const instanceUrl = activeInstance.slug
    ? `/instances/${activeInstance.slug}`
    : `/instances/${activeInstance.id}`;

  return (
    <div
      className="group relative h-full group/raid-card"
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setActiveUploadIndex(0);
      }}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setActiveUploadIndex(0);
        }
      }}
    >
      {uploads.length > 1 && (
        <div className="group/uploads absolute right-2 top-2 z-30">
          <button
            type="button"
            className="flex h-7 items-center justify-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-2.5 text-xs font-bold tabular-nums text-white shadow-lg backdrop-blur-md transition-colors hover:border-white/40 hover:bg-black/90 focus-visible:border-amber-300 focus-visible:outline-none"
            aria-label={`${uploads.length} duplicate logs`}
            aria-haspopup="true"
            title={`${uploads.length} duplicate logs`}
          >
            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            {uploads.length}
          </button>
          <div
            className="pointer-events-none absolute left-1/2 top-full flex -translate-x-1/2 -translate-y-1 origin-top flex-col gap-1 pt-1 opacity-0 scale-y-75 transition-[transform,opacity] duration-150 ease-out group-hover/uploads:pointer-events-auto group-hover/uploads:translate-y-0 group-hover/uploads:scale-y-100 group-hover/uploads:opacity-100 group-focus-within/uploads:pointer-events-auto group-focus-within/uploads:translate-y-0 group-focus-within/uploads:scale-y-100 group-focus-within/uploads:opacity-100"
            role="group"
            aria-label="Uploads"
          >
            {uploads.map((upload, index) => (
              <Link
                key={upload.id}
                to={upload.slug ? `/instances/${upload.slug}` : `/instances/${upload.id}`}
                aria-current={activeUploadIndex === index ? "true" : undefined}
                aria-label={`Upload ${index + 1} from ${upload.recorder_name || upload.uploader_name}`}
                title={upload.recorder_name || upload.uploader_name}
                className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold tabular-nums shadow-lg backdrop-blur-md outline-none transition-colors ${
                  activeUploadIndex === index
                    ? "border-sky-300/40 bg-sky-300/70 text-white"
                    : "border-white/20 bg-black/75 text-white/80 hover:border-white/40 hover:bg-black/90 hover:text-white focus:border-white/40 focus:bg-black/90 focus:text-white"
                }`}
                onMouseEnter={() => setActiveUploadIndex(index)}
                onFocus={() => setActiveUploadIndex(index)}
              >
                {index + 1}
              </Link>
            ))}
          </div>
        </div>
      )}

      {onExplore && activeInstance.has_positions && (
        <button
          type="button"
          onClick={() => onExplore(activeInstance)}
          className="absolute left-2 top-2 z-30 flex h-7 items-center gap-1.5 rounded-full border border-white/20 bg-black/75 px-2.5 text-xs font-semibold text-white shadow-lg backdrop-blur-md hover:border-primary hover:bg-black/90 focus-visible:border-primary focus-visible:outline-none"
        >
          <Box className="h-3.5 w-3.5" aria-hidden="true" />
          Explore in 3D
        </button>
      )}

      <Link to={instanceUrl} className="block h-full">
        <div className="relative h-full rounded-lg overflow-hidden cursor-pointer transition-all hover:scale-[1.02] hover:shadow-xl">
        {/* Solid color fallback background */}
        <div className="absolute inset-0 bg-gradient-to-br from-slate-800 to-slate-900" />
        
        {/* Background image - cropped to hide top/bottom decorative borders */}
        {!imageError && (
          <img
            src={backgroundImage}
            alt=""
            onError={() => setImageError(true)}
            className="absolute transition-transform duration-300 group-hover:scale-105 object-cover"
            style={{ 
              objectPosition: "center 35%", // Shift image up to show more of the artwork
              // Extend beyond container bounds to crop the decorative borders
              // WoW loading screens have ~12% borders at top and bottom
              top: "-15%",
              bottom: "-10%",
              left: 0,
              right: 0,
              width: "100%",
              height: "125%", // Taller than container to allow cropping
            }}
          />
        )}
        
        {/* Dark gradient overlay for text readability */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/50 to-black/30" />
        
        {/* Badge stack - top right corner */}
        {(parseScore !== undefined || activeInstance.has_positions || activeInstance.has_youtube_video || isHeroic(activeInstance) || activeInstance.mixed_difficulty) && (
          <div className={`absolute right-2 z-20 flex flex-col items-end gap-1.5 ${uploads.length > 1 ? "top-11" : "top-2"}`}>
            {parseScore !== undefined && (
              <div
                className={`bg-black/60 backdrop-blur-sm px-2 py-0.5 rounded shadow-lg text-sm font-bold tabular-nums ${parseColor(Math.round(parseScore))}`}
                title={parseScoreTitle ?? "Average guild parse for this raid"}
              >
                {Math.round(parseScore)}
              </div>
            )}
            {activeInstance.has_positions && (
              <div className="flex items-center gap-1.5 bg-sky-600/75 backdrop-blur-sm text-white/85 px-2 py-0.5 rounded shadow-lg" title="Has 3D positions">
                <Box className="h-4 w-4" />
                <span className="text-xs font-semibold">3D</span>
              </div>
            )}
            {activeInstance.has_youtube_video && (
              <div className="flex items-center gap-1.5 bg-red-600/75 backdrop-blur-sm text-white/85 px-2 py-0.5 rounded shadow-lg" title="Has YouTube video">
                <Youtube className="h-4 w-4" />
                <span className="text-xs font-semibold">Video</span>
              </div>
            )}
            {(isHeroic(activeInstance) || activeInstance.mixed_difficulty) && <HeroicBadge mixed={activeInstance.mixed_difficulty} />}
          </div>
        )}
        
        {/* Animated DPS bars - only shown on hover for cards with video */}
        {activeInstance.has_youtube_video && isHovered && (
          <div className="absolute bottom-20 left-4 right-16 z-5 space-y-0.5 opacity-0 group-hover:opacity-100 transition-opacity duration-300">
            {(() => {
              // Use uploaded_at as seed for deterministic randomization
              const seed = new Date(activeInstance.uploaded_at).getTime();
              const seededRandom = (i: number) => {
                const x = Math.sin(seed + i * 9999) * 10000;
                return x - Math.floor(x);
              };
              
              const colors = [
                'bg-red-500',      // Warrior
                'bg-purple-500',   // Warlock  
                'bg-orange-500',   // Druid
                'bg-blue-400',     // Mage
                'bg-green-500',    // Hunter
              ];
              
              // Shuffle colors based on seed
              const shuffledColors = [...colors].sort((_, __, idx = 0) => seededRandom(idx++) - 0.5);
              
              // Generate widths: start at 85-100, decrease by 8-18 each
              const widths: number[] = [];
              let currentWidth = 85 + seededRandom(100) * 15; // 85-100
              for (let i = 0; i < 5; i++) {
                widths.push(Math.round(currentWidth));
                currentWidth -= 8 + seededRandom(200 + i) * 10; // decrease by 8-18
              }
              
              return widths.map((width, i) => ({ width: Math.max(width, 20), color: shuffledColors[i] }));
            })().map((bar, i) => (
              <div 
                key={i}
                className={`h-2 ${bar.color} rounded-sm origin-left`}
                style={{ 
                  width: `${bar.width}%`,
                  transform: 'scaleX(0)',
                  opacity: 0,
                  animation: `barPulse 4s ease-in-out infinite`,
                  animationDelay: `${i * 150}ms`,
                }}
              />
            ))}
          </div>
        )}
        
        {/* Content */}
        <div className="relative z-10 p-4 h-full flex flex-col min-h-[200px]">
          {/* Header: Instance name */}
          <div className="mb-2">
            <h3 className="font-bold text-base text-white drop-shadow-lg group-hover:text-amber-300 transition-colors">
              <span
                {...entityAttributes({
                  kind: "raid",
                  id: activeInstance.id,
                  name: activeInstance.name,
                  difficultyName: activeInstance.difficulty_name,
                  maxPlayers: activeInstance.max_players || undefined,
                  logId: activeInstance.id,
                  startTime: activeInstance.first_encounter_time,
                  guildName: activeInstance.guild_name,
                })}
              >
                {activeInstance.name}
              </span>
            </h3>
            <p className="text-xs text-white/70 drop-shadow">
              {activeInstance.guild_name ? (
                <>
                  <span className="text-amber-300/90" {...guildAttributes(activeInstance.guild_id, activeInstance.guild_name)}>
                    &lt;{activeInstance.guild_name}&gt;
                  </span>
                  <span className="mx-1">·</span>
                  by {activeInstance.uploader_name}
                </>
              ) : (
                <>by {activeInstance.uploader_name}</>
              )}
            </p>
            {activeInstance.max_players > 0 && (
              <p className="text-xs text-white/70 font-medium drop-shadow">
                {activeInstance.max_players} Player
              </p>
            )}
          </div>

          {/* Spacer */}
          <div className="flex-1" />

          {/* Stats row */}
          <div className="flex items-center gap-3 text-xs text-white/80 mb-2">
            <span className="flex items-center gap-1 bg-black/40 px-2 py-0.5 rounded">
              <Users className="h-3 w-3" />
              {activeInstance.player_count}
            </span>
            <span data-chromatic="ignore" className="flex items-center gap-1 bg-black/40 px-2 py-0.5 rounded">
              <Clock className="h-3 w-3" />
              {formatDuration(activeInstance.duration_ms)}
            </span>
          </div>

          {/* Boss progress */}
          {bossCount != null && (
            <div className="flex items-center gap-2 mb-2">
              <div className={`flex items-center gap-1.5 px-2 py-1 rounded ${
                isFullClear
                  ? "bg-green-500/30 text-green-300"
                  : "bg-black/40 text-white/90"
              }`}>
                <Swords className="h-3.5 w-3.5" />
                <span className="text-sm font-semibold">
                  {activeInstance.boss_kills}/{bossCount}
                </span>
                {isFullClear && <CheckCircle className="h-3.5 w-3.5" />}
              </div>
            </div>
          )}

          {/* Encounter tags (optional, show first few) */}
          {activeInstance.encounters && activeInstance.encounters.length > 0 && (
            <div className="flex flex-wrap gap-1 mb-2">
              {activeInstance.encounters
                .filter(e => e.boss)
                .slice(0, 3)
                .map((enc, i) => {
                  const styleClasses = 
                    enc.kill_type === "clean" ? "bg-green-500/30 text-green-300" :
                    enc.kill_type === "partial" ? "bg-yellow-500/30 text-yellow-300" :
                    "bg-red-500/30 text-red-300";
                  return (
                    <span
                      key={i}
                      className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-xs font-medium ${styleClasses}`}
                      {...entityAttributes(bossEntity(activeInstance.name, enc.name))}
                    >
                      {enc.kill_type !== "wipe" ? (
                        <CheckCircle className="h-2.5 w-2.5" />
                      ) : (
                        <XCircle className="h-2.5 w-2.5" />
                      )}
                      <span className="truncate max-w-[70px]">{enc.name}</span>
                    </span>
                  );
                })}
              {activeInstance.encounters.filter(e => e.boss).length > 3 && (
                <span className="text-xs text-white/60 bg-black/40 px-1.5 py-0.5 rounded">
                  +{activeInstance.encounters.filter(e => e.boss).length - 3}
                </span>
              )}
            </div>
          )}

          {/* Footer: Time and realm */}
          <div data-chromatic="ignore" className="pt-2 border-t border-white/20 flex items-center justify-between text-xs text-white/60">
            <span>{formatRelativeTime(firstEncounterAt)}</span>
            <span className="truncate ml-2">{activeInstance.realm_name}</span>
          </div>
          </div>
        </div>
      </Link>
    </div>
  );
}
