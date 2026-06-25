import React, { useEffect, useState } from "react";

/** ------------ types ------------ */
type Chunk = { idx: number; source: string; text: string };
type DiffItem = { type: "added" | "removed" | "changed"; text: string };

type Flashcard = { q: string; a: string };
type AnalyticsStats = {
  characters: number;
  words: number;
  unique_words: number;
  sentences: number;
  reading_time_min: number;
  top_terms: [string, number][];
};

/** ------------ config ------------ */
const BASE_URL = "http://127.0.0.1:8000"; // FastAPI server
const MOCK_MODE = false;

/** ------------ api helper ------------ */
async function api<T>(path: string, opts: RequestInit = {}): Promise<T> {
  if (MOCK_MODE) {
    const mocked = await mockApi(path);
    return mocked as T;
  }
  const res = await fetch(`${BASE_URL}${path}`, opts);
  if (!res.ok) throw new Error(await res.text());
  return res.json();
}

/** optional mock for quick UI testing */
async function mockApi(path: string): Promise<unknown> {
  await new Promise((r) => setTimeout(r, 500));
  if (path === "/api/models") return { models: ["mistral:7b-instruct"] };
  if (path === "/api/collections") return { collections: ["default"] };
  if (path === "/api/search")
    return {
      chunks: [
        { idx: 1, source: "sample.pdf", text: "mock text 1..." },
        { idx: 2, source: "sample.pdf", text: "mock text 2..." },
      ],
    };
  if (path === "/api/agent")
    return { answer: "🤖 (mock) Structured answer with [1] [2]." };
  if (path === "/api/compare")
    return {
      diff: [
        { type: "added", text: "Added clause ABC" },
        { type: "changed", text: "Dates updated" },
      ],
    };
  if (path === "/api/summarize")
    return { summary: "Short mock summary." };
  if (path === "/api/extract")
    return { items: ["12/02/2024", "₹50,000", "70%"] };
  if (path === "/api/flashcards")
    return {
      cards: [
        { q: "What is AI?", a: "Simulation of human intelligence by machines." },
        { q: "One use of AI?", a: "Early disease detection." },
      ],
    };
  if (path === "/api/translate")
    return { translation: "यह एक मॉक अनुवाद है।" };
  if (path === "/api/analytics")
    return {
      stats: {
        characters: 1200,
        words: 220,
        unique_words: 140,
        sentences: 12,
        reading_time_min: 2,
        top_terms: [["learning", 8], ["system", 6]],
      },
    };
  if (path === "/api/tts") return { url: "/tts/mock.mp3" };
  return { ok: true };
}

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof Error && error.message.trim()) return error.message;
  if (typeof error === "string" && error.trim()) return error;
  return fallback;
}

/** ------------ small ui helpers ------------ */
function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      className={`px-4 py-2 rounded-xl text-sm border ${
        active ? "bg-black text-white" : "bg-white hover:bg-zinc-100"
      }`}
    >
      {children}
    </button>
  );
}

function SectionCard({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl border bg-white">
      <div className="p-4 border-b font-semibold">{title}</div>
      <div className="p-4 space-y-4">{children}</div>
    </div>
  );
}

function Spinner({ label }: { label: string }) {
  return (
    <div className="flex items-center gap-3 text-sm text-zinc-600">
      <div className="h-4 w-4 rounded-full border-2 border-zinc-300 border-t-transparent animate-spin" />
      <span>{label}</span>
    </div>
  );
}

/** =======================================================
 *                       APP
 *  ======================================================= */
export default function App() {
  const [tab, setTab] = useState<"ingest" | "search" | "agent" | "tools">(
    "ingest"
  );

  // collections / models
  const [collections, setCollections] = useState<string[]>(["default"]);
  const [collection, setCollection] = useState("default");
  const [models, setModels] = useState<string[]>([]);
  const [model, setModel] = useState("mistral:7b-instruct");

  // ingest
  const [queue, setQueue] = useState<File[]>([]);
  const [ingesting, setIngesting] = useState(false);
  const [progress, setProgress] = useState(0);

  // search (RAG)
  const [query, setQuery] = useState("");
  const [ragK, setRagK] = useState(4);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  // agent
  const [agentQ, setAgentQ] = useState("");
  const [agentA, setAgentA] = useState("");
  const [strict, setStrict] = useState(true);
  const [agentLoading, setAgentLoading] = useState(false);

  // compare
  const [fileA, setFileA] = useState<File | null>(null);
  const [fileB, setFileB] = useState<File | null>(null);
  const [diff, setDiff] = useState<DiffItem[]>([]);

  // tools states
  const [sumText, setSumText] = useState("");
  const [summary, setSummary] = useState("");
  const [sumLoading, setSumLoading] = useState(false);

  const [extractText, setExtractText] = useState("");
  const [extracted, setExtracted] = useState<string[]>([]);
  const [extractLoading, setExtractLoading] = useState(false);

  const [fcText, setFcText] = useState("");
  const [flashcards, setFlashcards] = useState<Flashcard[]>([]);
  const [fcLoading, setFcLoading] = useState(false);

  const [trText, setTrText] = useState("");
  const [trLang, setTrLang] = useState("hi");
  const [translation, setTranslation] = useState("");
  const [trLoading, setTrLoading] = useState(false);

  const [anText, setAnText] = useState("");
  const [stats, setStats] = useState<AnalyticsStats | null>(null);
  const [anLoading, setAnLoading] = useState(false);

  const [ttsText, setTtsText] = useState("");
  const [ttsLang, setTtsLang] = useState("en");
  const [ttsUrl, setTtsUrl] = useState("");
  const [ttsLoading, setTtsLoading] = useState(false);

  // initial load
  useEffect(() => {
    (async () => {
      try {
        const m = await api<{ models: string[] }>("/api/models", {
          method: "GET",
        });
        setModels(m.models || []);
        if (m.models?.length) setModel(m.models[0]);
      } catch (error) {
        console.warn("Failed to load models", error);
      }
      try {
        const c = await api<{ collections: string[] }>("/api/collections", {
          method: "GET",
        });
        setCollections(c.collections || ["default"]);
        if (c.collections?.length) setCollection(c.collections[0]);
      } catch (error) {
        console.warn("Failed to load collections", error);
      }
    })();
  }, []);

  /** -------- actions -------- */
  async function createCollection() {
    const name = prompt("New collection name?")?.trim();
    if (!name) return;
    await api("/api/collections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    });
    setCollections((x) => Array.from(new Set([...x, name])));
    setCollection(name);
  }

  async function resetCollection() {
    await api("/api/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ collection }),
    });
    setChunks([]);
    setAgentA("");
    alert("Vector store cleared for this collection.");
  }

  async function ingestNow() {
    if (!queue.length) return alert("Add some PDFs first.");
    setIngesting(true);
    setProgress(10);
    try {
      for (const f of queue) {
        const fd = new FormData();
        fd.append("file", f);
        fd.append("collection", collection);
        await api("/api/upload", { method: "POST", body: fd });
      }
      setProgress(60);
      await api("/api/ingest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collection }),
      });
      setProgress(100);
      alert("Ingest complete!");
      setQueue([]);
    } catch (error: unknown) {
      alert(errorMessage(error, "Ingest failed."));
    } finally {
      setTimeout(() => setIngesting(false), 400);
      setTimeout(() => setProgress(0), 1000);
    }
  }

  async function doSearch() {
    if (!query.trim()) return alert("Enter a query.");
    setSearchLoading(true);
    setChunks([]);
    try {
      const res = await api<{ chunks: Chunk[] }>("/api/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ collection, query, k: ragK }),
      });
      setChunks(res.chunks || []);
    } catch (error: unknown) {
      alert(errorMessage(error, "Search failed."));
    } finally {
      setSearchLoading(false);
    }
  }

  async function runAgent() {
    if (!agentQ.trim()) return alert("Enter a question.");
    setAgentLoading(true);
    setAgentA("");
    try {
      const res = await api<{ answer: string }>("/api/agent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          collection,
          query: agentQ,
          max_chunks: 6,
          model,
          strict,
        }),
      });
      setAgentA(res.answer || "");
    } catch (error: unknown) {
      alert(errorMessage(error, "Agent failed."));
    } finally {
      setAgentLoading(false);
    }
  }

  async function runCompare() {
    if (!fileA || !fileB) return alert("Pick two PDFs first.");
    const fd = new FormData();
    fd.append("fileA", fileA);
    fd.append("fileB", fileB);
    fd.append("collection", collection);
    const res = await api<{ diff: DiffItem[] }>("/api/compare", {
      method: "POST",
      body: fd,
    });
    setDiff(res.diff || []);
  }

  // ---------- tools handlers ----------
  async function doSummarize() {
    if (!sumText.trim()) return setSummary("");
    setSumLoading(true);
    setSummary("");
    try {
      const res = await api<{ summary: string }>("/api/summarize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: sumText, model }),
      });
      setSummary(res.summary || "");
    } catch (error: unknown) {
      setSummary(errorMessage(error, "Summarizer error."));
    } finally {
      setSumLoading(false);
    }
  }

  async function doExtract() {
    if (!extractText.trim()) return setExtracted([]);
    setExtractLoading(true);
    setExtracted([]);
    try {
      const res = await api<{ items: string[] }>("/api/extract", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: extractText }),
      });
      setExtracted(res.items || []);
    } catch (error: unknown) {
      setExtracted([errorMessage(error, "Extractor error.")]);
    } finally {
      setExtractLoading(false);
    }
  }

  async function doFlashcards() {
    if (!fcText.trim()) return setFlashcards([]);
    setFcLoading(true);
    setFlashcards([]);
    try {
      const res = await api<{ cards: Flashcard[] }>("/api/flashcards", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: fcText, num: 10, model }),
      });
      setFlashcards(res.cards || []);
    } catch (error: unknown) {
      setFlashcards([]);
      alert(errorMessage(error, "Flashcard error."));
    } finally {
      setFcLoading(false);
    }
  }

  async function doTranslate() {
    if (!trText.trim()) return setTranslation("");
    setTrLoading(true);
    setTranslation("");
    try {
      const res = await api<{ translation: string }>("/api/translate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: trText, target_lang: trLang, model }),
      });
      setTranslation(res.translation || "");
    } catch (error: unknown) {
      setTranslation(errorMessage(error, "Translate error."));
    } finally {
      setTrLoading(false);
    }
  }

  async function doAnalytics() {
    if (!anText.trim()) return setStats(null);
    setAnLoading(true);
    setStats(null);
    try {
      const res = await api<{ stats: AnalyticsStats }>("/api/analytics", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: anText }),
      });
      setStats(res.stats || null);
    } catch (error: unknown) {
      setStats(null);
      alert(errorMessage(error, "Analytics error."));
    } finally {
      setAnLoading(false);
    }
  }

  async function doTTS() {
    if (!ttsText.trim()) return setTtsUrl("");
    setTtsLoading(true);
    setTtsUrl("");
    try {
      const res = await api<{ url: string; error?: string }>("/api/tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: ttsText, lang: ttsLang }),
      });
      if (res.url) {
        // serve from backend (BASE_URL + res.url)
        setTtsUrl(`${BASE_URL}${res.url}`);
      } else {
        alert(res.error || "TTS failed.");
      }
    } catch (error: unknown) {
      alert(errorMessage(error, "TTS error."));
    } finally {
      setTtsLoading(false);
    }
  }

  /** -------- UI -------- */
  return (
    <div className="min-h-dvh bg-gradient-to-b from-white to-zinc-50">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b bg-white/80 backdrop-blur">
        <div className="mx-auto max-w-6xl px-4 py-3 flex items-center gap-3">
          <div className="font-semibold">Document Intelligence</div>
          <span className="text-xs rounded-full px-2 py-0.5 bg-zinc-900 text-white">
            RAG + Agent + Tools
          </span>

          <div className="ml-auto flex items-center gap-2">
            <select
              value={collection}
              onChange={(e) => setCollection(e.target.value)}
              className="h-10 rounded-xl border px-3"
            >
              {collections.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <button
              onClick={createCollection}
              className="h-10 px-3 rounded-xl border hover:bg-zinc-100"
            >
              New
            </button>
            <button
              onClick={resetCollection}
              className="h-10 px-3 rounded-xl border text-red-600 hover:bg-red-50"
            >
              Reset
            </button>
          </div>
        </div>
      </header>

      {/* Main */}
      <main className="mx-auto max-w-6xl px-4 py-6 space-y-6">
        {/* Tabs */}
        <div className="inline-flex rounded-xl border bg-white p-1">
          <TabButton active={tab === "ingest"} onClick={() => setTab("ingest")}>
            Ingest
          </TabButton>
          <TabButton active={tab === "search"} onClick={() => setTab("search")}>
            Search
          </TabButton>
          <TabButton active={tab === "agent"} onClick={() => setTab("agent")}>
            Agent
          </TabButton>
          <TabButton active={tab === "tools"} onClick={() => setTab("tools")}>
            Tools
          </TabButton>
        </div>

        {/* INGEST */}
        {tab === "ingest" && (
          <SectionCard title="Upload & Ingest PDFs">
            <div
              className="border-2 border-dashed rounded-2xl p-8 text-center"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const files = Array.from(e.dataTransfer.files || []).filter(
                  (f) => f.type === "application/pdf"
                );
                setQueue((q) => [...q, ...(files as File[])]);
              }}
            >
              <div className="font-medium mb-1">
                Drop PDF files here or click to browse
              </div>
              <div className="text-sm text-zinc-500">
                We won’t upload until you click Ingest
              </div>
              <div className="mt-4">
                <input
                  type="file"
                  accept="application/pdf"
                  multiple
                  onChange={(e) => {
                    const files = Array.from(e.target.files || []);
                    setQueue((q) => [...q, ...(files as File[])]);
                  }}
                  className="inline-block"
                />
              </div>
            </div>

            {queue.length > 0 && (
              <div className="rounded-xl border p-4">
                <div className="font-medium mb-2">Queued files</div>
                <ul className="text-sm grid md:grid-cols-2 gap-2">
                  {queue.map((f, i) => (
                    <li key={i} className="truncate">
                      • {f.name}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center gap-3">
              <button
                onClick={ingestNow}
                disabled={ingesting || queue.length === 0}
                className={`h-10 px-4 rounded-2xl text-white ${
                  ingesting || queue.length === 0
                    ? "bg-zinc-400"
                    : "bg-black hover:bg-black/90"
                }`}
              >
                Ingest into {collection}
              </button>
              {ingesting && (
                <>
                  <div className="w-56 h-2 rounded-full bg-zinc-200 overflow-hidden">
                    <div
                      className="h-full bg-black transition-all"
                      style={{ width: `${progress}%` }}
                    />
                  </div>
                  <Spinner label="Extracting & embedding…" />
                </>
              )}
            </div>
          </SectionCard>
        )}

        {/* SEARCH (RAG) */}
        {tab === "search" && (
          <SectionCard title="Ask (Extractive RAG)">
            <div className="grid md:grid-cols-[1fr_120px] gap-3">
              <input
                className="h-10 w-full rounded-xl border px-3"
                placeholder="e.g. Summarize the skills section"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
              <input
                className="h-10 w-full rounded-xl border px-3"
                type="number"
                min={1}
                max={10}
                value={ragK}
                onChange={(e) => setRagK(Number(e.target.value || 4))}
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={doSearch}
                disabled={searchLoading}
                className={`h-10 px-4 rounded-2xl text-white ${
                  searchLoading ? "bg-zinc-400" : "bg-black hover:bg-black/90"
                }`}
              >
                {searchLoading ? "Searching…" : "Search"}
              </button>
              {searchLoading && <Spinner label="Searching your documents…" />}
            </div>

            {chunks.length > 0 && (
              <div className="space-y-2">
                <div className="text-sm text-zinc-500">Top chunks</div>
                <div className="grid gap-3">
                  {chunks.map((c) => (
                    <div key={c.idx} className="border rounded-xl p-3">
                      <div className="flex items-center gap-2 text-xs mb-2">
                        <span className="px-2 py-0.5 rounded-full border">
                          [{c.idx}]
                        </span>
                        <span className="text-zinc-500">{c.source}</span>
                      </div>
                      <div className="whitespace-pre-wrap text-sm leading-relaxed">
                        {c.text}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </SectionCard>
        )}

        {/* AGENT */}
        {tab === "agent" && (
          <SectionCard title="Strict Agent (PDF-only)">
            <div className="grid md:grid-cols-[1fr_220px_160px] gap-3">
              <input
                className="h-10 w-full rounded-xl border px-3"
                placeholder="Ask anything about your PDFs (e.g., give Q&A style summary)"
                value={agentQ}
                onChange={(e) => setAgentQ(e.target.value)}
              />
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="h-10 rounded-xl border px-3"
              >
                {[model, ...models.filter((m) => m !== model)].map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={strict}
                  onChange={(e) => setStrict(e.target.checked)}
                />
                Strict (PDF-only)
              </label>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={runAgent}
                disabled={agentLoading}
                className={`h-10 px-4 rounded-2xl text-white ${
                  agentLoading ? "bg-zinc-400" : "bg-black hover:bg-black/90"
                }`}
              >
                {agentLoading ? "Running…" : "Run Agent"}
              </button>
              {agentLoading && <Spinner label="Agent is running… please wait" />}
            </div>

            {agentA && (
              <div className="border rounded-2xl p-4 leading-relaxed whitespace-pre-wrap">
                {agentA}
              </div>
            )}
          </SectionCard>
        )}

        {/* TOOLS */}
        {tab === "tools" && (
          <div className="grid lg:grid-cols-2 gap-6">
            {/* Compare */}
            <SectionCard title="Compare PDFs">
              <div className="grid md:grid-cols-2 gap-3">
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setFileA(e.target.files?.[0] || null)}
                />
                <input
                  type="file"
                  accept="application/pdf"
                  onChange={(e) => setFileB(e.target.files?.[0] || null)}
                />
              </div>
              <button
                onClick={runCompare}
                className="h-10 px-4 rounded-2xl bg-black text-white hover:bg-black/90"
              >
                Compare
              </button>
              {diff.length > 0 && (
                <div className="space-y-2">
                  {diff.map((d, i) => (
                    <div key={i} className="rounded-xl border p-3 text-sm">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs mr-2 ${
                          d.type === "added"
                            ? "bg-zinc-900 text-white"
                            : d.type === "removed"
                            ? "bg-red-600 text-white"
                            : "bg-zinc-100"
                        }`}
                      >
                        {d.type}
                      </span>
                      {d.text}
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Summarizer */}
            <SectionCard title="Quick Summarizer">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={8}
                placeholder="Paste text to summarize..."
                value={sumText}
                onChange={(e) => setSumText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={doSummarize}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Summarize
                </button>
                {sumLoading && <Spinner label="Summarizing…" />}
              </div>
              {summary && (
                <div className="rounded-xl border p-3 text-sm whitespace-pre-wrap">
                  {summary}
                </div>
              )}
            </SectionCard>

            {/* Extractor */}
            <SectionCard title="Keyword / Entity Extractor">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={8}
                placeholder="Paste text or ask: Extract dates, penalties, parties..."
                value={extractText}
                onChange={(e) => setExtractText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={doExtract}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Extract
                </button>
                {extractLoading && <Spinner label="Extracting…" />}
              </div>
              {extracted.length > 0 && (
                <ul className="text-sm grid gap-1">
                  {extracted.map((x, i) => (
                    <li key={i}>• {x}</li>
                  ))}
                </ul>
              )}
            </SectionCard>

            {/* Flashcards */}
            <SectionCard title="Flashcard Generator">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={8}
                placeholder="Paste study text (syllabus/notes) to generate Q/A cards..."
                value={fcText}
                onChange={(e) => setFcText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={doFlashcards}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Generate Flashcards
                </button>
                {fcLoading && <Spinner label="Generating…" />}
              </div>
              {flashcards.length > 0 && (
                <div className="grid sm:grid-cols-2 gap-3">
                  {flashcards.map((c, i) => (
                    <div key={i} className="border rounded-xl p-3">
                      <div className="font-medium mb-1">Q{i + 1}. {c.q}</div>
                      <div className="text-sm text-zinc-700">A. {c.a}</div>
                    </div>
                  ))}
                </div>
              )}
            </SectionCard>

            {/* Translator */}
            <SectionCard title="Translator">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={6}
                placeholder="Paste text to translate..."
                value={trText}
                onChange={(e) => setTrText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <select
                  className="h-10 rounded-xl border px-3"
                  value={trLang}
                  onChange={(e) => setTrLang(e.target.value)}
                >
                  <option value="hi">Hindi</option>
                  <option value="bn">Bengali</option>
                  <option value="te">Telugu</option>
                  <option value="ta">Tamil</option>
                  <option value="mr">Marathi</option>
                  <option value="gu">Gujarati</option>
                  <option value="pa">Punjabi</option>
                  <option value="ur">Urdu</option>
                  <option value="en">English</option>
                </select>
                <button
                  onClick={doTranslate}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Translate
                </button>
                {trLoading && <Spinner label="Translating…" />}
              </div>
              {translation && (
                <div className="rounded-xl border p-3 text-sm whitespace-pre-wrap">
                  {translation}
                </div>
              )}
            </SectionCard>

            {/* Analytics */}
            <SectionCard title="Document Analytics">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={6}
                placeholder="Paste text to analyze (word count, top terms, reading time)..."
                value={anText}
                onChange={(e) => setAnText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <button
                  onClick={doAnalytics}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Analyze
                </button>
                {anLoading && <Spinner label="Crunching numbers…" />}
              </div>
              {stats && (
                <div className="text-sm space-y-2">
                  <div className="grid sm:grid-cols-2 gap-2">
                    <div className="rounded-xl border p-3">
                      <div>Characters: <b>{stats.characters}</b></div>
                      <div>Words: <b>{stats.words}</b></div>
                      <div>Unique words: <b>{stats.unique_words}</b></div>
                      <div>Sentences: <b>{stats.sentences}</b></div>
                      <div>Reading time: <b>{stats.reading_time_min} min</b></div>
                    </div>
                    <div className="rounded-xl border p-3">
                      <div className="mb-2">Top terms:</div>
                      <ul className="grid gap-1">
                        {stats.top_terms.map(([w, n], i) => (
                          <li key={i}>• {w} — {n}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                </div>
              )}
            </SectionCard>

            {/* TTS */}
            <SectionCard title="Read Aloud (Text-to-Speech)">
              <textarea
                className="w-full rounded-xl border p-3"
                rows={4}
                placeholder="Paste text to speak..."
                value={ttsText}
                onChange={(e) => setTtsText(e.target.value)}
              />
              <div className="flex items-center gap-3">
                <select
                  className="h-10 rounded-xl border px-3"
                  value={ttsLang}
                  onChange={(e) => setTtsLang(e.target.value)}
                >
                  <option value="en">English</option>
                  <option value="hi">Hindi</option>
                </select>
                <button
                  onClick={doTTS}
                  className="h-10 px-4 rounded-2xl border hover:bg-zinc-100"
                >
                  Generate Audio
                </button>
                {ttsLoading && <Spinner label="Generating audio…" />}
              </div>
              {ttsUrl && (
                <audio className="w-full" controls src={ttsUrl} />
              )}
            </SectionCard>
          </div>
        )}

        <footer className="py-8 text-center text-xs text-zinc-500">
          Built with React + Tailwind. Backend at {BASE_URL}.
        </footer>
      </main>
    </div>
  );
}
