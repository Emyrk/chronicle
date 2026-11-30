export function Hero() {
  return (
    <header className="relative mx-auto w-full max-w-6xl px-4 pb-12 pt-14 text-center sm:px-6 sm:pt-20 lg:px-8">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,_var(--primary-darker)_0%,_transparent_58%)] opacity-40" />
      <div className="relative">
        <img
          src="/chronicle-logo.svg"
          alt="Chronicle"
          className="mx-auto h-20 w-auto drop-shadow-[0_4px_12px_rgba(0,0,0,0.55)] sm:h-28"
        />
        <h1 className="mt-5 font-wow text-2xl font-bold tracking-tight sm:text-4xl">
          Combat Log Analysis for <span className="text-primary">Classic WoW</span>
        </h1>
        <p className="mx-auto mt-5 max-w-2xl text-base leading-7 text-muted-foreground sm:text-lg">
          Upload your raid's combat log and see every pull: who did the damage, who kept the raid
          alive, and what happened in the seconds before each death.
        </p>
        <nav aria-label="Landing page navigation" className="mt-5 flex flex-wrap items-center justify-center gap-x-7 gap-y-2 text-sm text-muted-foreground">
          <a href="#supported-servers" className="transition-colors hover:text-foreground">
            Find your server
          </a>
          <a
            href="https://github.com/Emyrk/chronicle"
            target="_blank"
            rel="noreferrer noopener"
            className="transition-colors hover:text-foreground"
          >
            GitHub
          </a>
          <a href="/self-hosting/" className="transition-colors hover:text-foreground">
            Ask Chronicle about your server →
          </a>
        </nav>
      </div>
    </header>
  );
}
