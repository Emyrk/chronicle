import { ArrowLeft } from "lucide-react";

export function AboutPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <a href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Chronicle home
      </a>
      <header className="mb-10 mt-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">The project</p>
        <h1 className="mt-3 font-wow text-4xl font-bold sm:text-5xl">About Chronicle</h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">
          Combat logs tell you what happened. Chronicle helps you understand why it mattered.
        </p>
      </header>
      <div className="space-y-10 text-muted-foreground [&_p]:leading-8 [&_h2]:font-wow [&_h2]:text-2xl [&_h2]:font-bold [&_h2]:text-foreground [&_h2]:mb-4">
        <section aria-labelledby="purpose-heading">
          <h2 id="purpose-heading">Built for players and raid leaders</h2>
          <p>
            Chronicle is a source-available combat-log analysis project for Classic World of
            Warcraft communities. It turns recorded combat events into reports covering damage,
            healing, deaths, casts, buffs, and debuffs. Players can investigate their own performance,
            while raid leaders can review encounters and discuss the next pull with their team.
          </p>
          <p className="mt-4">
            A meter is a starting point, not the whole story. A useful review asks which targets
            took damage, what happened before a death, or whether an ability was used at the right
            moment. Chronicle's customizable report panels and filters help you explore those
            questions rather than judge a run only by its totals.
          </p>
        </section>
        <section aria-labelledby="communities-heading">
          <h2 id="communities-heading">A home for each server's reports</h2>
          <p>
            This website is the entry point to Chronicle. The interactive tools, uploads, and
            reports live on server-specific deployments. Choose your community from the{" "}
            <a href="/#supported-servers" className="text-primary underline underline-offset-4 hover:text-foreground">supported server directory</a>{" "}
            to find its logs and rankings. Server mechanics, logging requirements, and supported
            features can differ, so check the instructions on your deployment before recording
            or uploading a run.
          </p>
        </section>
        <section aria-labelledby="source-heading">
          <h2 id="source-heading">Source available, with room to contribute</h2>
          <p>
            Chronicle's code is available on{" "}
            <a href="https://github.com/Emyrk/chronicle" className="text-primary underline underline-offset-4 hover:text-foreground">GitHub</a>{" "}
            for people who want to study the implementation, report bugs, or contribute improvements.
            Communities interested in operating a licensed non-commercial deployment can review
            the project's{" "}
            <a href="/self-hosting/" className="text-primary underline underline-offset-4 hover:text-foreground">self-hosting requirements</a>.
          </p>
          <p className="mt-4">
            The project is supported through community contributions and advertising on eligible
            deployments. You can read{" "}
            <a href="/ads/" className="text-primary underline underline-offset-4 hover:text-foreground">why Chronicle runs ads</a>{" "}
            or explore ways to{" "}
            <a href="/support/" className="text-primary underline underline-offset-4 hover:text-foreground">support its development and hosting</a>.
          </p>
        </section>
        <section aria-labelledby="questions-heading" className="rounded-xl border border-border bg-card p-6">
          <h2 id="questions-heading">Questions or feedback?</h2>
          <p>
            Visit the{" "}
            <a href="/contact/" className="text-primary underline underline-offset-4 hover:text-foreground">contact page</a>{" "}
            for help with reports, bug reports, and questions about bringing Chronicle to your community.
            Our{" "}
            <a href="/privacy/" className="text-primary underline underline-offset-4 hover:text-foreground">privacy policy</a>{" "}
            explains how information is collected and used.
          </p>
        </section>
      </div>
    </div>
  );
}
