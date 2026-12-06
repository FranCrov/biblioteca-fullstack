import { useState, type FormEvent } from "react";
import { useAskCatalogMutation, useResolveCatalogProposalMutation, type Proposal } from "../store/catalog-chat";

const actionLabels: Record<Proposal["action"], string> = {
  create: "book creation", archive: "book archive", edit: "book edit", restore: "book restoration", cover: "book cover replacement",
};

export function CatalogChat() {
  const [ask] = useAskCatalogMutation();
  const [resolve] = useResolveCatalogProposalMutation();
  const [prompt, setPrompt] = useState("");
  const [history, setHistory] = useState<{ prompt: string; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [coverReady, setCoverReady] = useState(false);
  const [coverFailed, setCoverFailed] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const question = prompt.trim();
    if (!question || busy || proposal) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await ask({ prompt: question, history: history.slice(-4).map((turn) => ({ ...turn, text: turn.text.slice(0, 2000) })) }).unwrap();
      setHistory((turns) => [...turns, { prompt: question, text: result.text }].slice(-20));
      setProposal(result.proposal);
      setCoverReady(false);
      setCoverFailed(false);
      setPrompt("");
    } catch (failure) {
      const status = (failure as { status?: number })?.status;
      setError(status === 429 ? "Chat usage limit reached. Try again later." : "Could not get an answer. Try again later.");
    } finally {
      setBusy(false);
    }
  }

  async function decide(confirm: boolean) {
    if (!proposal || busy) return;
    setBusy(true);
    setError("");
    try {
      await resolve({ id: proposal.id, confirm }).unwrap();
      setNotice(confirm ? "Book action completed." : "Proposal canceled.");
    } catch {
      setError("Could not complete the request. Check the catalog before requesting a new action.");
    } finally {
      setProposal(undefined);
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-2xl space-y-5">
      <h1 className="font-display text-3xl">Catalog chat</h1>
      <p>Ask about books or availability. Administrators can request changes and Internet covers for review. Your questions are sent to Groq. Do not include personal information.</p>
      <ol aria-label="Conversation" className="space-y-4" aria-live="polite">
        {history.map((turn, index) => <li key={index} className="rounded-xl bg-white p-4">
          <p className="font-semibold">{turn.prompt}</p><p className="whitespace-pre-wrap">{turn.text}</p>
        </li>)}
      </ol>
      {proposal && <fieldset className="space-y-3 rounded-xl border p-4" disabled={busy}>
        <legend>Confirm {actionLabels[proposal.action]}</legend>
        <dl>{Object.entries(proposal.details).filter(([key]) => key !== "coverUrl" && key !== "source").map(([key, value]) => <div key={key}>
          <dt className="inline font-semibold">{key}: </dt><dd className="inline">{String(value)}</dd>
        </div>)}</dl>
        {proposal.action === "restore" && <p>Restoring returns this book to the public catalog without changing its loan availability.</p>}
        {proposal.action === "cover" && <div className="space-y-3">
          <p>This will replace the current cover. Confirm only if the image matches this edition.</p>
          <img className="max-h-64 max-w-full rounded-lg object-contain" src={String(proposal.details.coverUrl)}
            alt={`Proposed cover of ${proposal.details.title}`} referrerPolicy="no-referrer"
            onLoad={() => setCoverReady(true)} onError={() => setCoverFailed(true)} />
          <a className="underline" href={String(proposal.details.source)} target="_blank" rel="noopener noreferrer">Source: Open Library</a>
          {coverFailed && <p role="alert">Could not preview this cover. Cancel and request another search.</p>}
        </div>}
        <button type="button" className="btn-secondary mr-2" onClick={() => void decide(false)}>Cancel</button>
        <button type="button" className="btn-primary" disabled={proposal.action === "cover" && (!coverReady || coverFailed)} onClick={() => void decide(true)}>Confirm</button>
      </fieldset>}
      <form onSubmit={submit} className="space-y-2">
        <label htmlFor="catalog-question">Question</label>
        <textarea id="catalog-question" className="block w-full rounded-xl border p-3" value={prompt} maxLength={1000}
          onChange={(event) => setPrompt(event.target.value)} disabled={busy || Boolean(proposal)} />
        <button className="btn-primary" disabled={!prompt.trim() || busy || Boolean(proposal)}>Send</button>
      </form>
      {busy && <p role="status">Working…</p>}
      {notice && <p role="status">{notice}</p>}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
