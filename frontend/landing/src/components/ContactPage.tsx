import { ArrowLeft, ArrowUpRight } from "lucide-react";

export function ContactPage() {
  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6 sm:py-16">
      <a href="/" className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Chronicle home
      </a>
      <header className="mb-10 mt-10">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">Get in touch</p>
        <h1 className="mt-3 font-wow text-4xl font-bold sm:text-5xl">Contact Chronicle</h1>
        <p className="mt-5 text-lg leading-8 text-muted-foreground">
          Need help reading a report, uploading a log, or bringing Chronicle to your server?
          Use the channels below to ask questions and share feedback.
        </p>
      </header>
      <div className="space-y-10">
        <section aria-labelledby="discord-heading" className="rounded-xl border border-primary/40 bg-card p-6 sm:p-8">
          <h2 id="discord-heading" className="font-wow text-2xl font-bold">Questions and community support</h2>
          <p className="mt-4 leading-8 text-muted-foreground">
            Join the Chronicle Discord for help with reports, upload problems, feature ideas,
            and questions about running Chronicle for your community. Include the server you
            play on and a description of what you are trying to do.
          </p>
          <a href="https://discord.gg/gz97ABFVAj" className="mt-6 inline-flex items-center gap-2 rounded-md bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground hover:bg-primary/90">
            Join the Chronicle Discord <ArrowUpRight aria-hidden="true" className="h-4 w-4" />
          </a>
        </section>
        <section aria-labelledby="bugs-heading">
          <h2 id="bugs-heading" className="font-wow text-2xl font-bold">Report a software bug</h2>
          <p className="mt-4 leading-8 text-muted-foreground">
            If you can reproduce a problem, check the{" "}
            <a href="https://github.com/Emyrk/chronicle/issues" className="text-primary underline underline-offset-4 hover:text-foreground">GitHub issue tracker</a>{" "}
            for an existing report before opening a new issue. A useful bug report includes:
          </p>
          <ul className="mt-4 list-disc space-y-2 pl-5 leading-7 text-muted-foreground">
            <li>The server and affected page or public report link.</li>
            <li>The steps that led to the problem.</li>
            <li>What you expected and what actually happened.</li>
            <li>Your browser and device, plus a screenshot if it helps explain the issue.</li>
          </ul>
        </section>
        <section aria-labelledby="hosting-heading">
          <h2 id="hosting-heading" className="font-wow text-2xl font-bold">Server and hosting questions</h2>
          <p className="mt-4 leading-8 text-muted-foreground">
            If you represent a server or want to run a community deployment, read the{" "}
            <a href="/self-hosting/" className="text-primary underline underline-offset-4 hover:text-foreground">self-hosting requirements</a>{" "}
            and contact the project through Discord. Share your client version, logging format,
            and whether you want Chronicle-hosted or self-hosted infrastructure so the discussion
            starts with the relevant details.
          </p>
        </section>
        <section aria-labelledby="privacy-contact-heading" className="border-t border-border pt-8">
          <h2 id="privacy-contact-heading" className="font-wow text-2xl font-bold">Keep private information private</h2>
          <p className="mt-4 leading-8 text-muted-foreground">
            Discord discussions and GitHub issues may be public. Do not post passwords, account
            tokens, or other sensitive information. If your question involves private account
            information, ask how to contact a maintainer privately before sharing those details.
            See the{" "}
            <a href="/privacy/" className="text-primary underline underline-offset-4 hover:text-foreground">privacy policy</a>{" "}
            for information about data handling and privacy-related requests.
          </p>
        </section>
      </div>
    </div>
  );
}
