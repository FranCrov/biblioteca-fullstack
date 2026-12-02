import { useState, type FormEvent } from "react";
import { useAskCatalogMutation, useResolveCatalogProposalMutation, type Proposal } from "../store/catalog-chat";

export function CatalogChat() {
  const [ask] = useAskCatalogMutation();
  const [resolve] = useResolveCatalogProposalMutation();
  const [prompt, setPrompt] = useState("");
  const [history, setHistory] = useState<{ prompt: string; text: string }[]>([]);
  const [proposal, setProposal] = useState<Proposal>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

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
      <p>Ask about books or availability. Your questions are sent to Groq. Do not include personal information.</p>
      <ol aria-label="Conversation" className="space-y-4" aria-live="polite">
        {history.map((turn, index) => <li key={index} className="rounded-xl bg-white p-4">
          <p className="font-semibold">{turn.prompt}</p><p className="whitespace-pre-wrap">{turn.text}</p>
        </li>)}
      </ol>
      {proposal && <fieldset className="space-y-3 rounded-xl border p-4" disabled={busy}>
        <legend>Confirm {proposal.action === "create" ? "book creation" : "book archive"}</legend>
        <dl>{Object.entries(proposal.details).map(([key, value]) => <div key={key}>
          <dt className="inline font-semibold">{key}: </dt><dd className="inline">{String(value)}</dd>
        </div>)}</dl>
        <button type="button" className="btn-secondary mr-2" onClick={() => void decide(false)}>Cancel</button>
        <button type="button" className="btn-primary" onClick={() => void decide(true)}>Confirm</button>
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
