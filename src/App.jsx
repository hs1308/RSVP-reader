import { useEffect, useMemo, useRef, useState } from "react";
import ePub from "epubjs";
import * as pdfjsLib from "pdfjs-dist";
import pdfWorker from "pdfjs-dist/build/pdf.worker.min.mjs?url";

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

const DEFAULT_WPM = 320;
const MIN_WPM = 120;
const MAX_WPM = 900;

function App() {
  const [status, setStatus] = useState("Upload a PDF or EPUB to begin.");
  const [documentData, setDocumentData] = useState(null);
  const [selectedSectionIndex, setSelectedSectionIndex] = useState(0);
  const [selectedWordIndex, setSelectedWordIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [wpm, setWpm] = useState(DEFAULT_WPM);
  const [searchQuery, setSearchQuery] = useState("");
  const timerRef = useRef(null);

  const currentSection = documentData?.sections?.[selectedSectionIndex] ?? null;

  const filteredSections = useMemo(() => {
    if (!documentData) {
      return [];
    }

    if (!searchQuery.trim()) {
      return documentData.sections.map((section, index) => ({ section, index }));
    }

    const query = searchQuery.toLowerCase();
    return documentData.sections
      .map((section, index) => ({ section, index }))
      .filter(({ section }) => section.text.toLowerCase().includes(query));
  }, [documentData, searchQuery]);

  const totalWords = currentSection?.words.length ?? 0;
  const currentWord = currentSection?.words[selectedWordIndex] ?? "Ready";

  useEffect(() => {
    window.clearTimeout(timerRef.current);

    if (!isPlaying || !currentSection || selectedWordIndex >= currentSection.words.length - 1) {
      return undefined;
    }

    timerRef.current = window.setTimeout(() => {
      setSelectedWordIndex((value) => {
        const next = value + 1;
        if (next >= currentSection.words.length - 1) {
          setIsPlaying(false);
        }
        return Math.min(next, currentSection.words.length - 1);
      });
    }, wordsPerMinuteToDelay(wpm));

    return () => window.clearTimeout(timerRef.current);
  }, [currentSection, isPlaying, selectedWordIndex, wpm]);

  function resetPlayback(sectionIndex = selectedSectionIndex, wordIndex = selectedWordIndex) {
    setIsPlaying(false);
    setSelectedSectionIndex(sectionIndex);
    setSelectedWordIndex(wordIndex);
  }

  async function handleUpload(event) {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setStatus(`Parsing ${file.name}...`);
    setIsPlaying(false);

    try {
      const nextDocument = file.name.toLowerCase().endsWith(".pdf")
        ? await parsePdf(file)
        : await parseEpub(file);

      setDocumentData({
        name: file.name,
        type: nextDocument.type,
        sections: nextDocument.sections,
      });
      setSelectedSectionIndex(0);
      setSelectedWordIndex(0);
      setSearchQuery("");
      setStatus(
        `${file.name} loaded. ${nextDocument.sections.length} ${
          nextDocument.type === "pdf" ? "pages" : "sections"
        } ready to browse.`,
      );
    } catch (error) {
      console.error(error);
      setDocumentData(null);
      setStatus(error.message || "Could not parse that file.");
    } finally {
      event.target.value = "";
    }
  }

  function handleSelectSection(index) {
    resetPlayback(index, 0);
  }

  function handleWordPick(wordIndex) {
    resetPlayback(selectedSectionIndex, wordIndex);
  }

  function jumpBy(offset) {
    if (!currentSection) {
      return;
    }

    setIsPlaying(false);
    setSelectedWordIndex((value) => clamp(value + offset, 0, currentSection.words.length - 1));
  }

  return (
    <div className="app-shell">
      <div className="page-glow page-glow-left" />
      <div className="page-glow page-glow-right" />

      <header className="topbar">
        <p className="eyebrow">RSVP Reader</p>
      </header>

      <main className="workspace">
        <section className="player-panel panel">
          <div className="panel-head">
            <div>
              <p className="eyebrow">Reader</p>
              <h2>{documentData?.name ?? "No document loaded"}</h2>
            </div>
            <div className="reader-actions">
              <label className="inline-upload">
                <span>{documentData ? "Re-upload" : "Upload file"}</span>
                <input
                  type="file"
                  accept=".pdf,.epub,application/pdf,application/epub+zip"
                  onChange={handleUpload}
                />
              </label>
            </div>
          </div>

          <div className="rsvp-stage">
            <div className="guide-line guide-line-top" />
            <div className="guide-line guide-line-bottom" />
            <div className="focus-notch" />
            <div className="focus-notch focus-notch-bottom" />
            <div className="word-shell">{renderWord(currentWord)}</div>
          </div>

          <div className="transport">
            <button type="button" className="ghost-button" onClick={() => jumpBy(-10)} disabled={!currentSection}>
              -10
            </button>
            <button
              type="button"
              className="primary-button"
              onClick={() => setIsPlaying((value) => !value)}
              disabled={!currentSection}
            >
              {isPlaying ? "Pause" : "Play"}
            </button>
            <button type="button" className="ghost-button" onClick={() => jumpBy(10)} disabled={!currentSection}>
              +10
            </button>
          </div>

          <div className="controls-grid">
            <label className="control-card">
              <span>Speed</span>
              <strong>{wpm} WPM</strong>
              <input
                type="range"
                min={MIN_WPM}
                max={MAX_WPM}
                step="10"
                value={wpm}
                onChange={(event) => setWpm(Number(event.target.value))}
              />
            </label>

            <div className="control-card">
              <span>Location</span>
              <strong>
                {currentSection
                  ? `${currentSection.label} · word ${selectedWordIndex + 1} of ${totalWords}`
                  : "Choose a document"}
              </strong>
              <input
                type="range"
                min="0"
                max={Math.max(totalWords - 1, 0)}
                step="1"
                value={Math.min(selectedWordIndex, Math.max(totalWords - 1, 0))}
                onChange={(event) => handleWordPick(Number(event.target.value))}
                disabled={!currentSection}
              />
            </div>
          </div>
        </section>

        <section className="browser-panel panel">
          <div className="browser-toolbar">
            <div>
              <p className="eyebrow">Browse</p>
              <h2>{documentData ? "Choose where to start" : "Your text will appear here"}</h2>
            </div>

            <input
              className="search-input"
              type="search"
              placeholder="Search loaded text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              disabled={!documentData}
            />
          </div>

          <div className="browser-layout">
            <aside className="section-list">
              {filteredSections.length > 0 ? (
                filteredSections.map(({ section, index }) => (
                  <button
                    key={section.id}
                    type="button"
                    className={index === selectedSectionIndex ? "section-chip active" : "section-chip"}
                    onClick={() => handleSelectSection(index)}
                  >
                    <strong>{section.label}</strong>
                    <span>{section.preview}</span>
                  </button>
                ))
              ) : (
                <div className="empty-state">
                  {documentData ? "No matching pages or sections." : "Upload a document to browse its text."}
                </div>
              )}
            </aside>

            <article className="text-panel">
              {currentSection ? (
                <>
                  <div className="text-panel-head">
                    <h3>{currentSection.label}</h3>
                    <p>Click any word below to start the RSVP player from that exact spot.</p>
                  </div>

                  <div className="word-grid">
                    {currentSection.words.map((word, index) => (
                      <button
                        key={`${currentSection.id}-${index}-${word}`}
                        type="button"
                        className={index === selectedWordIndex ? "word-token active" : "word-token"}
                        onClick={() => handleWordPick(index)}
                      >
                        {word}
                      </button>
                    ))}
                  </div>
                </>
              ) : (
                <div className="empty-state large">
                  Load a file, then browse by page or chapter and pick your starting word.
                </div>
              )}
            </article>
          </div>
        </section>
      </main>
    </div>
  );
}

function renderWord(word) {
  if (!word) {
    return null;
  }

  const displayWord = splitLongWord(word);
  const pivotSource = displayWord.replace("\n", "");
  const pivot = Math.min(Math.max(Math.floor(pivotSource.length * 0.35), 0), pivotSource.length - 1);
  let sourceIndex = 0;
  const chars = [];

  for (let index = 0; index < displayWord.length; index += 1) {
    const character = displayWord[index];
    if (character === "\n") {
      chars.push(<br key={`break-${word}-${index}`} />);
      continue;
    }

    const className = sourceIndex === pivot ? "pivot-letter" : undefined;
    chars.push(
      <span key={`${word}-${index}`} className={className}>
        {character}
      </span>,
    );
    sourceIndex += 1;
  }

  return chars;
}

async function parsePdf(file) {
  const buffer = await file.arrayBuffer();
  const loadingTask = pdfjsLib.getDocument({ data: buffer });
  const pdf = await loadingTask.promise;
  const sections = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const textContent = await page.getTextContent();
    const text = normalizePdfText(textContent.items);

    if (!text.trim()) {
      continue;
    }

    const words = tokenize(text);
    if (words.length === 0) {
      continue;
    }

    sections.push({
      id: `page-${pageNumber}`,
      label: `Page ${pageNumber}`,
      preview: text.slice(0, 100),
      text,
      words,
    });
  }

  if (sections.length === 0) {
    throw new Error("This PDF did not expose readable text. It may be image-only.");
  }

  return { type: "pdf", sections };
}

async function parseEpub(file) {
  const buffer = await file.arrayBuffer();
  const book = ePub(buffer);
  await book.ready;

  const sections = [];
  let position = 1;

  for (const item of book.spine.spineItems) {
    const section = book.section(item.href);
    const loaded = await section.load(book.load.bind(book));
    const root = loaded?.documentElement ?? loaded;
    const text = normalizeText(root?.textContent ?? "");
    section.unload();

    if (!text.trim()) {
      continue;
    }

    const words = tokenize(text);
    if (words.length === 0) {
      continue;
    }

    sections.push({
      id: item.idref || `section-${position}`,
      label: item.idref ? titleFromId(item.idref, position) : `Section ${position}`,
      preview: text.slice(0, 100),
      text,
      words,
    });
    position += 1;
  }

  if (sections.length === 0) {
    throw new Error("This EPUB did not expose readable section text.");
  }

  return { type: "epub", sections };
}

function normalizePdfText(items) {
  const lines = [];
  let currentLine = [];
  let lastY = null;

  for (const item of items) {
    if (!item.str?.trim()) {
      continue;
    }

    const y = item.transform?.[5] ?? 0;
    if (lastY !== null && Math.abs(y - lastY) > 4 && currentLine.length > 0) {
      lines.push(currentLine.join(" "));
      currentLine = [];
    }

    currentLine.push(item.str);
    lastY = y;
  }

  if (currentLine.length > 0) {
    lines.push(currentLine.join(" "));
  }

  return normalizeText(lines.join("\n"));
}

function normalizeText(text) {
  return text.replace(/\s+/g, " ").replace(/ ?([,.;:!?])/g, "$1").trim();
}

function tokenize(text) {
  return text
    .split(/\s+/)
    .map((word) => word.trim())
    .filter(Boolean);
}

function titleFromId(id, position) {
  return id
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (match) => match.toUpperCase()) || `Section ${position}`;
}

function wordsPerMinuteToDelay(wpm) {
  return Math.max(40, Math.round((60_000 / wpm) * 0.92));
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function splitLongWord(word) {
  const cleanLength = word.length;
  if (cleanLength <= 10) {
    return word;
  }

  const splitIndex = Math.max(5, Math.ceil(cleanLength * 0.6));
  return `${word.slice(0, splitIndex)}\n${word.slice(splitIndex)}`;
}

export default App;
