import { useState } from "react";
import { Coffee } from "lucide-react";
import { DiscordIcon } from "./DiscordIcon";
import { CryptoCoinIcon, PatreonIcon, SponsorsHeartIcon } from "./BrandIcons";
import { CryptoTipModal } from "./CryptoTipModal";

const DISCORD_URL = "https://discord.gg/gz97ABFVAj";
const PATREON_URL = "https://www.patreon.com/cw/ChronicleClassic";
const BUY_ME_A_COFFEE_URL = "https://buymeacoffee.com/chronicleclassic";
const SUPPORT_URL = "https://chronicleclassic.com/support/";
const ADS_URL = "https://chronicleclassic.com/ads/";
const SELF_HOSTING_URL = "https://chronicleclassic.com/self-hosting/";
const PRIVACY_URL = "https://chronicleclassic.com/privacy/";
const PATREON_TOOLTIP =
  "Financial contributions are greatly appreciated, but never required. Visit the patreon link to learn more!";

const GITHUB_URL = "https://github.com/Emyrk/chronicle";
const GITHUB_SPONSORS_URL = "https://github.com/sponsors/Emyrk";

export function Footer({ year = new Date().getFullYear() }: { year?: number }) {
  const [cryptoModalOpen, setCryptoModalOpen] = useState(false);

  return (
    <footer className="border-t border-border bg-muted/30">
      <div className="container mx-auto px-4 py-8">
        <div className="grid grid-cols-1 gap-8 sm:grid-cols-3">
          {/* Project */}
          <div>
            <h4 className="font-semibold mb-3">Chronicle</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li><a href="/case-studies/" className="hover:text-foreground">Case studies</a></li>
              <li><a href="/servers/" className="hover:text-foreground">Server directory</a></li>
              <li>
                <a href="/about/" className="hover:text-foreground transition-colors">About Chronicle</a>
              </li>
              <li>
                <a href="/case-studies/" className="hover:text-foreground transition-colors">Case Studies</a>
              </li>
              <li>
                <a href="/contact/" className="hover:text-foreground transition-colors">Contact and help</a>
              </li>
              <li>
                <a
                  href="/warcraft-logs/"
                  className="hover:text-foreground transition-colors"
                >
                  Chronicle vs Warcraft Logs
                </a>
              </li>
            </ul>
          </div>

          {/* Community */}
          <div>
            <h4 className="font-semibold mb-3">Community</h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <a
                  href={DISCORD_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground transition-colors inline-flex items-center gap-1"
                >
                  <DiscordIcon className="h-4 w-4" />
                  Discord
                </a>
              </li>
              <li>
                <a
                  href={GITHUB_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground transition-colors"
                >
                  GitHub
                </a>
              </li>
              <li>
                <a
                  href={SELF_HOSTING_URL}
                  className="hover:text-foreground transition-colors"
                >
                  Self Hosted Requirements
                </a>
              </li>
            </ul>
          </div>

          {/* Support */}
          <div>
            <h4 className="font-semibold mb-3">
              <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer" className="hover:underline">Support Chronicle</a>
            </h4>
            <ul className="space-y-2 text-sm text-muted-foreground">
              <li>
                <a
                  href={GITHUB_SPONSORS_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground transition-colors inline-flex items-center gap-1"
                >
                  <SponsorsHeartIcon className="h-4 w-4 text-pink-400" />
                  GitHub Sponsors
                </a>
              </li>
              <li>
                <a
                  href={PATREON_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={PATREON_TOOLTIP}
                  className="hover:text-foreground transition-colors inline-flex items-center gap-1"
                >
                  <PatreonIcon className="h-4 w-4 text-[#FF424D]" />
                  Patreon
                </a>
              </li>
              <li>
                <a
                  href={BUY_ME_A_COFFEE_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hover:text-foreground transition-colors inline-flex items-center gap-1"
                >
                  <Coffee aria-hidden="true" className="h-4 w-4 text-yellow-400" />
                  Buy Me a Coffee
                </a>
              </li>
              <li>
                <button
                  onClick={() => setCryptoModalOpen(true)}
                  className="hover:text-foreground transition-colors inline-flex items-center gap-1 cursor-pointer"
                >
                  <CryptoCoinIcon className="h-4 w-4" />
                  Tip with Crypto
                </button>
              </li>
              <li>
                <a
                  href={ADS_URL}
                  className="hover:text-foreground transition-colors"
                >
                  Why Chronicle Runs Ads
                </a>
              </li>
            </ul>
          </div>
        </div>
        {/* Legal */}
        <div className="mt-8 flex flex-wrap items-baseline gap-x-6 gap-y-2 border-t border-border pt-6 text-xs text-muted-foreground">
          <p>© {year} Chronicle</p>
          <p>
            Source-available raid log analysis for Classic World of Warcraft.
            Per-server terms are on each server's Chronicle.
          </p>
          <a href={PRIVACY_URL} className="hover:text-foreground transition-colors sm:ml-auto">Privacy Policy</a>
        </div>
      </div>
      {cryptoModalOpen && (
        <CryptoTipModal
          open
          onClose={() => setCryptoModalOpen(false)}
        />
      )}
    </footer>
  );
}
