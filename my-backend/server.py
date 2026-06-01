import io, os, re, shutil, difflib, uuid, json
from typing import List, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, Body
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

# PDF parsing
from pypdf import PdfReader
import pdfplumber

# LangChain / Vector store / LLM
from langchain_text_splitters import RecursiveCharacterTextSplitter
from langchain_community.vectorstores import Chroma
from langchain_community.embeddings import HuggingFaceEmbeddings
from langchain_community.chat_models import ChatOllama
from langchain.agents import Tool, initialize_agent, AgentType

# ------------------- config -------------------
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
UPLOAD_DIR = os.path.join(BASE_DIR, "uploads")
DB_DIR = os.path.join(BASE_DIR, "chroma_store")
TTS_DIR = os.path.join(BASE_DIR, "tts")  # serve mp3s from here

EMBED_MODEL = "sentence-transformers/all-MiniLM-L6-v2"
OLLAMA_MODEL_DEFAULT = "mistral:7b-instruct"  # ensure it's pulled in Ollama
OLLAMA_URL = "http://127.0.0.1:11434"

os.makedirs(UPLOAD_DIR, exist_ok=True)
os.makedirs(DB_DIR, exist_ok=True)
os.makedirs(TTS_DIR, exist_ok=True)

# ------------------- app -------------------
app = FastAPI(title="Document Intelligence API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],   # simple for local dev
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# serve generated audio files
app.mount("/tts", StaticFiles(directory=TTS_DIR), name="tts")

# ------------------- helpers -------------------
def extract_text_pypdf(filelike) -> str:
    reader = PdfReader(filelike)
    out = []
    for p in reader.pages:
        try:
            out.append(p.extract_text() or "")
        except Exception:
            out.append("")
    return "\n".join(out)

def extract_text_pdfplumber(filelike) -> str:
    filelike.seek(0)
    parts = []
    with pdfplumber.open(filelike) as pdf:
        for p in pdf.pages:
            try:
                parts.append(p.extract_text() or "")
            except Exception:
                parts.append("")
    return "\n".join(parts)

def robust_extract_text(file_bytes: bytes) -> str:
    b1 = io.BytesIO(file_bytes)
    txt = extract_text_pypdf(b1)
    if len((txt or "").strip()) >= 50:
        return txt
    b2 = io.BytesIO(file_bytes)
    t2 = extract_text_pdfplumber(b2)
    return t2 if len((t2 or "").strip()) > len((txt or "").strip()) else txt

def chunk_text(text: str, chunk_size=1000, overlap=120) -> List[str]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=chunk_size, chunk_overlap=overlap,
        length_function=len, separators=["\n\n", "\n", " ", ""]
    )
    return splitter.split_text(text or "")

def get_embedder():
    return HuggingFaceEmbeddings(
        model_name=EMBED_MODEL,
        model_kwargs={"device": "cpu"},
        encode_kwargs={"normalize_embeddings": True},
    )

def collection_path(name: str) -> str:
    safe = re.sub(r"[^a-zA-Z0-9_.-]+", "_", (name or "default").strip() or "default")
    return os.path.join(DB_DIR, safe)

def get_vdb(collection: str) -> Chroma:
    pdir = collection_path(collection)
    if not os.path.isdir(pdir):
        raise FileNotFoundError(f"Vector store for collection '{collection}' not found. Ingest first.")
    return Chroma(persist_directory=pdir, embedding_function=get_embedder())

def save_upload(f: UploadFile, collection: str) -> str:
    safe_name = re.sub(r"[/\\]+", "_", f.filename or "file.pdf")
    dest_dir = os.path.join(UPLOAD_DIR, os.path.basename(collection_path(collection)))
    os.makedirs(dest_dir, exist_ok=True)
    dest_path = os.path.join(dest_dir, safe_name)
    with open(dest_path, "wb") as w:
        shutil.copyfileobj(f.file, w)
    return dest_path

def get_llm(model: str = OLLAMA_MODEL_DEFAULT, temperature: float = 0.2):
    return ChatOllama(model=model, temperature=temperature, base_url=OLLAMA_URL)

# ------------------- schemas -------------------
class IngestReq(BaseModel):
    collection: str

class SearchReq(BaseModel):
    collection: str
    query: str
    k: int = 4

class AgentReq(BaseModel):
    collection: str
    query: str
    model: str = OLLAMA_MODEL_DEFAULT
    max_chunks: int = 6
    strict: bool = True

class ResetReq(BaseModel):
    collection: str

class CreateCollectionReq(BaseModel):
    name: str

class SummarizeReq(BaseModel):
    text: str
    model: str = OLLAMA_MODEL_DEFAULT

class ExtractReq(BaseModel):
    text: str

class TranslateReq(BaseModel):
    text: str
    target_lang: str = "hi"
    model: str = OLLAMA_MODEL_DEFAULT

class FlashcardReq(BaseModel):
    text: str
    num: int = 10
    model: str = OLLAMA_MODEL_DEFAULT

class AnalyticsReq(BaseModel):
    text: str

class TtsReq(BaseModel):
    text: str
    lang: str = "en"  # e.g., "en", "hi"

# ------------------- endpoints: core -------------------
@app.get("/api/health")
def health():
    return {"ok": True}

@app.get("/api/models")
def list_models():
    # best-effort list from Ollama
    try:
        import requests
        r = requests.get(f"{OLLAMA_URL}/api/tags", timeout=3)
        names = [m["name"] for m in r.json().get("models", [])]
        return {"models": names or [OLLAMA_MODEL_DEFAULT]}
    except Exception:
        return {"models": [OLLAMA_MODEL_DEFAULT]}

@app.get("/api/collections")
def get_collections():
    if not os.path.exists(DB_DIR):
        return {"collections": []}
    cols = [d for d in os.listdir(DB_DIR) if os.path.isdir(os.path.join(DB_DIR, d))]
    return {"collections": cols or ["default"]}

@app.post("/api/collections")
def create_collection(req: CreateCollectionReq):
    path = collection_path(req.name)
    os.makedirs(path, exist_ok=True)
    os.makedirs(os.path.join(UPLOAD_DIR, os.path.basename(path)), exist_ok=True)
    return {"ok": True, "collection": os.path.basename(path)}

@app.post("/api/upload")
def upload(file: UploadFile = File(...), collection: str = Form("default")):
    path = save_upload(file, collection)
    return {"ok": True, "path": path}

@app.post("/api/ingest")
def ingest(req: IngestReq):
    coll = req.collection
    upload_folder = os.path.join(UPLOAD_DIR, os.path.basename(collection_path(coll)))
    if not os.path.isdir(upload_folder):
        return {"ok": False, "message": "No uploaded files for this collection yet."}

    texts, metas = [], []
    for fname in os.listdir(upload_folder):
        if not fname.lower().endswith(".pdf"):
            continue
        fp = os.path.join(upload_folder, fname)
        with open(fp, "rb") as r:
            data = r.read()
        txt = robust_extract_text(data)
        if txt.strip():
            chunks = chunk_text(txt)
            texts.extend(chunks)
            metas.extend([{"source": fname}] * len(chunks))

    if not texts:
        return {"ok": False, "message": "No text extracted from PDFs."}

    vdb = Chroma.from_texts(
        texts=texts,
        embedding=get_embedder(),
        persist_directory=collection_path(coll),
        metadatas=metas,
    )
    vdb.persist()
    return {"ok": True, "chunks": len(texts)}

@app.post("/api/search")
def search(req: SearchReq):
    k = max(1, req.k)
    try:
        vdb = get_vdb(req.collection)
    except FileNotFoundError as e:
        return {"chunks": [], "message": str(e)}
    docs = vdb.max_marginal_relevance_search(req.query, k=k, fetch_k=k * 3)
    out = []
    for i, d in enumerate(docs, start=1):
        out.append({
            "idx": i,
            "source": (d.metadata or {}).get("source", "unknown"),
            "text": d.page_content
        })
    return {"chunks": out}

@app.post("/api/agent")
def agent(req: AgentReq):
    # ensure vector DB exists
    vdb = get_vdb(req.collection)
    retriever = vdb.as_retriever(search_type="mmr", search_kwargs={"k": min(8, req.max_chunks), "fetch_k": 24})

    def pdf_search_tool(q: str) -> str:
        docs = retriever.get_relevant_documents(q)
        parts = []
        for i, d in enumerate(docs, start=1):
            src = (d.metadata or {}).get("source", "unknown")
            parts.append(f"[{i}] (source: {src}) {d.page_content}")
        return "\n\n".join(parts[: req.max_chunks])

    tools = [Tool(
        name="PDF Search",
        func=pdf_search_tool,
        description="Search inside indexed PDFs. Returns passages with [index] source tags."
    )]

    llm = get_llm(req.model, temperature=0.2)
    agent_exec = initialize_agent(
        tools=tools,
        llm=llm,
        agent=AgentType.CHAT_CONVERSATIONAL_REACT_DESCRIPTION,
        handle_parsing_errors=True,
        verbose=False,
    )

    system = (
        "You are a helpful, precise document analysis agent.\n"
        "- ALWAYS call the 'PDF Search' tool first with a focused query before answering.\n"
        "- Use ONLY the passages returned by the tool as your source of truth.\n"
        "- Produce a well-structured answer with headings and bullet points.\n"
        "- When summarizing Q&A-style PDFs, list each question and give a clear, concise explanation.\n"
        "- Cite sources inline as [1], [2], etc. These indices must match the passages from the tool output.\n"
        f"{'Do not answer from prior knowledge; rely only on tool output.' if req.strict else ''}"
    )
    resp = agent_exec.invoke({"input": f"{system}\n\nUser question: {req.query}", "chat_history": []})
    return {"answer": resp.get("output", '').strip()}

@app.post("/api/compare")
def compare(fileA: UploadFile = File(...), fileB: UploadFile = File(...), collection: str = Form("default")):
    a_bytes = fileA.file.read()
    b_bytes = fileB.file.read()
    a = robust_extract_text(a_bytes).splitlines()
    b = robust_extract_text(b_bytes).splitlines()
    diff = []
    for line in difflib.unified_diff(a, b, lineterm=""):
        if line.startswith(("+++", "---", "@@")):
            continue
        if line.startswith("+"):
            diff.append({"type": "added", "text": line[1:]})
        elif line.startswith("-"):
            diff.append({"type": "removed", "text": line[1:]})
    return {"diff": diff[:50]}

@app.post("/api/reset")
def reset(req: ResetReq):
    path = collection_path(req.collection)
    if os.path.isdir(path):
        shutil.rmtree(path)
    os.makedirs(path, exist_ok=True)
    return {"ok": True}

# ------------------- endpoints: lightweight text tools -------------------
@app.post("/api/summarize")
def summarize(req: SummarizeReq):
    """Summarize plain text using Ollama model."""
    text = (req.text or "").strip()
    if not text:
        return {"summary": ""}
    llm = get_llm(req.model, temperature=0.3)
    prompt = (
        "Summarize the following text in 3–4 concise sentences. "
        "Be specific and avoid repeating the input verbatim.\n\n"
        f"{text}"
    )
    try:
        resp = llm.invoke(prompt)
        content = getattr(resp, "content", None)
        return {"summary": content if content is not None else str(resp)}
    except Exception as e:
        # very small fallback if LLM not available
        paras = [p.strip() for p in text.splitlines() if p.strip()]
        return {"summary": "\n".join(paras[:4]) + f"\n\n(Note: LLM error: {e})"}

@app.post("/api/extract")
def extract(req: ExtractReq):
    """Simple regex extractor for quick testing."""
    text = (req.text or "").strip()
    if not text:
        return {"items": []}
    import re
    dates = re.findall(r"\b\d{1,2}[/-]\d{1,2}[/-]\d{2,4}\b", text)
    rupees = re.findall(r"₹\s?\d[\d,]*", text)
    perc   = re.findall(r"\b\d{1,3}%\b", text)
    emails = re.findall(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}", text)
    phones = re.findall(r"\+?\d[\d\s-]{8,}\d", text)
    items = list(dict.fromkeys(dates + rupees + perc + emails + phones))
    return {"items": items[:100]}

# ------------------- NEW: Translator -------------------
@app.post("/api/translate")
def translate(req: TranslateReq):
    text = (req.text or "").strip()
    if not text:
        return {"translation": ""}
    llm = get_llm(req.model, temperature=0.2)
    prompt = (
        f"Translate the text below to {req.target_lang}. "
        "Return only the translation with no extra commentary.\n\n"
        f"{text}"
    )
    try:
        resp = llm.invoke(prompt)
        content = getattr(resp, "content", None)
        return {"translation": content if content is not None else str(resp)}
    except Exception as e:
        return {"translation": f"(translation error: {e})"}

# ------------------- NEW: Flashcards -------------------
@app.post("/api/flashcards")
def flashcards(req: FlashcardReq):
    text = (req.text or "").strip()
    if not text:
        return {"cards": []}
    llm = get_llm(req.model, temperature=0.4)
    prompt = (
        "Create flashcards from the text below. "
        f"Generate {req.num} concise Q/A pairs. "
        "Output STRICT JSON array like: "
        '[{"q":"Question 1?","a":"Answer 1."},{"q":"Question 2?","a":"Answer 2."}]\n\n'
        f"{text}"
    )
    try:
        resp = llm.invoke(prompt)
        content = getattr(resp, "content", "") or str(resp)
        # try to parse JSON
        start = content.find("[")
        end = content.rfind("]")
        if start != -1 and end != -1:
            arr = json.loads(content[start:end+1])
            cards: List[Dict[str, Any]] = []
            for obj in arr:
                q = (obj.get("q") or "").strip()
                a = (obj.get("a") or "").strip()
                if q and a:
                    cards.append({"q": q, "a": a})
            return {"cards": cards[: req.num]}
        # fallback: simple line parsing
        lines = [l.strip("-• ").strip() for l in content.splitlines() if l.strip()]
        cards = []
        for line in lines:
            if "?" in line:
                q, _, a = line.partition("?")
                if a:
                    cards.append({"q": q.strip()+"?", "a": a.strip()})
        return {"cards": cards[: req.num]}
    except Exception as e:
        return {"cards": [], "error": str(e)}

# ------------------- NEW: Analytics -------------------
@app.post("/api/analytics")
def analytics(req: AnalyticsReq):
    text = (req.text or "").strip()
    if not text:
        return {"stats": {}}
    import re
    from collections import Counter

    words = re.findall(r"[A-Za-z']+", text.lower())
    word_count = len(words)
    unique_count = len(set(words))
    top_terms = [w for w in words if len(w) > 3]
    top = Counter(top_terms).most_common(10)

    # sentence estimate
    sentences = re.split(r"[.!?]+", text)
    sentences = [s.strip() for s in sentences if s.strip()]
    sent_count = len(sentences)

    # reading time (approx 200 wpm)
    minutes = max(1, int(round(word_count / 200.0)))

    stats = {
        "characters": len(text),
        "words": word_count,
        "unique_words": unique_count,
        "sentences": sent_count,
        "reading_time_min": minutes,
        "top_terms": top,
    }
    return {"stats": stats}

# ------------------- NEW: TTS (mp3) -------------------
@app.post("/api/tts")
def tts(req: TtsReq):
    text = (req.text or "").strip()
    if not text:
        return {"url": ""}
    # try gTTS (needs internet). If not installed or fails, return error.
    try:
        from gtts import gTTS
        fname = f"{uuid.uuid4().hex}.mp3"
        fpath = os.path.join(TTS_DIR, fname)
        tts = gTTS(text=text, lang=req.lang)
        tts.save(fpath)
        # served at /tts/<fname>
        return {"url": f"/tts/{fname}"}
    except Exception as e:
        return {"url": "", "error": f"TTS error: {e}"}
