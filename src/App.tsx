import { useEffect, useMemo, useState } from 'react';
import { BookOpen, Check, Copy, Download, FileText, Search, X } from 'lucide-react';

type ScriptMode = 'naskh' | 'nastaliq';
type ViewMode = 'editorial' | 'raw';

interface TocEntry {
  num: string;
  title: string;
  page: string;
}

interface ParsedBlock {
  id: string;
  kind: 'heading' | 'toc' | 'paragraph';
  text: string;
  tocEntries?: TocEntry[];
  matchedTopicTitle?: string;
}

const KNOWN_TOPICS = [
  'پیشِ لفظ',
  'تعارفِ مصنف',
  'عقائد متعلقہ ذات و صفاتِ الٰہی',
  'عقائدِ متعلقۂ نبوّت',
  'عقائد متعلقہ نبوت',
  'نبی و رسول کی تعریف',
  'قراءتِ متواترہ کا انکار کفر ہے',
  'نسخ کی تحقیق',
  'عصمتِ انبیاء',
  'معجزہ، ارہاص، کرامت، معونت اور استدراج کی تعریف',
  'خصائصِ حضورِ اکرم',
  'مرتبۂ شفاعتِ کبریٰ',
  'فرشتوں کا بیان',
  'جنّات کا بیان',
  'جنات کا بیان',
  'عالمِ برزخ کا بیان',
  'مرنے کے بعد روح کا بدن سے تعلق',
  'منکر و نکیر کے سوالات',
  'عذابِ قبر',
  'علاماتِ قیامت',
  'حشر کا بیان',
  'حساب و کتاب',
  'حوضِ کوثر',
  'میزان و لواء الحمد و پل صراط',
  'جنت کا بیان',
  'دوزخ کا بیان',
  'ایمان و کفر کا بیان',
  'قادیانی کے کفریات',
  'رافضیوں کے عقائد',
  'وہابیہ کے عقائد و کفریات',
  'غیر مقلدین',
  'بدعت کے معنی',
  'امامت کا بیان',
  'خلافتِ راشدہ',
  'ولایت کا بیان',
  'شرائطِ بیعت',
  'مآخذ و مراجع',
];

function isHeadingBlock(block: string): boolean {
  const trimmed = block.trim();
  if (!trimmed || trimmed.includes('\n')) return false;
  if (trimmed.length > 120) return false;
  if (/^(عقیدہ|مسئلہ|تنبیہ|فائدہ|ضروری تنبیہ)/.test(trimmed)) return false;
  if (/[۔؟!]$/.test(trimmed) && !KNOWN_TOPICS.some((t) => trimmed.includes(t))) {
    return false;
  }
  if (
    trimmed === 'فہرست' ||
    trimmed === 'پیشِ لفظ' ||
    trimmed === 'مآخذ و مراجع' ||
    trimmed === 'بسم اللہ الرحمن الرحیم' ||
    KNOWN_TOPICS.some((t) => trimmed.includes(t))
  ) {
    return true;
  }
  return trimmed.length <= 65 && !trimmed.includes('،') && !trimmed.includes('۔');
}

function parseBookText(raw: string): {
  blocks: ParsedBlock[];
  toc: TocEntry[];
  anchors: { id: string; title: string }[];
  wordCount: number;
} {
  const chunks = raw
    .split(/\n{2,}/)
    .map((c) => c.trim())
    .filter(Boolean);

  const blocks: ParsedBlock[] = [];
  const toc: TocEntry[] = [];
  const anchors: { id: string; title: string }[] = [];

  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i];
    const lines = chunk.split('\n').map((l) => l.trim()).filter(Boolean);

    const pipeRows = lines.filter((l) => l.includes(' | '));
    if (pipeRows.length >= 3) {
      const entries: TocEntry[] = [];
      for (const row of pipeRows) {
        const parts = row.split('|').map((s) => s.trim());
        if (parts.length === 3) {
          if (parts[0] === 'نمبر شمار') continue;
          const entry = { num: parts[0], title: parts[1], page: parts[2] };
          entries.push(entry);
          toc.push(entry);
        }
      }
      blocks.push({
        id: `block-${i}`,
        kind: 'toc',
        text: chunk,
        tocEntries: entries,
      });
      continue;
    }

    if (isHeadingBlock(chunk)) {
      const id = `sec-${i}`;
      blocks.push({
        id,
        kind: 'heading',
        text: chunk,
      });
      if (chunk !== 'بسم اللہ الرحمن الرحیم' && chunk !== 'فہرست') {
        anchors.push({ id, title: chunk });
      }
      continue;
    }

    blocks.push({
      id: `block-${i}`,
      kind: 'paragraph',
      text: chunk,
    });
  }

  const wordCount = raw.trim() ? raw.trim().split(/\s+/).length : 0;
  return { blocks, toc, anchors, wordCount };
}

function renderFormattedParagraph(text: string) {
  const leadMatch = text.match(/^((?:عقیدہ|مسئلہ|تنبیہ|ضروری تنبیہ|فائدہ)(?:\s*\([۰-۹0-9]+\))?\s*[:：]?)\s*([\s\S]*)$/);
  if (leadMatch) {
    return (
      <>
        <strong className="font-bold text-[#14532D]">{leadMatch[1]} </strong>
        <span>{leadMatch[2]}</span>
      </>
    );
  }
  return text;
}

export default function App() {
  const [rawText, setRawText] = useState<string>('');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [scriptMode, setScriptMode] = useState<ScriptMode>('naskh');
  const [viewMode, setViewMode] = useState<ViewMode>('editorial');
  const [fontSize, setFontSize] = useState<number>(19);
  const [copied, setCopied] = useState<boolean>(false);

  useEffect(() => {
    let active = true;
    fetch('/bahar-e-shariat-hissa-1.txt')
      .then((res) => {
        if (!res.ok) throw new Error('کتاب کی فائل لوڈ نہیں ہو سکی۔');
        return res.text();
      })
      .then((text) => {
        if (active) {
          setRawText(text);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'فائل لوڈ کرنے میں خرابی پیش آئی۔');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, []);

  const parsed = useMemo(() => parseBookText(rawText), [rawText]);

  const filteredBlocks = useMemo(() => {
    const q = searchQuery.trim();
    if (!q) return parsed.blocks;
    return parsed.blocks.filter((b) => b.text.includes(q));
  }, [parsed.blocks, searchQuery]);

  const handleDownload = () => {
    if (!rawText) return;
    const blob = new Blob([rawText], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'bahar-e-shariat-hissa-1.txt';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleCopy = async () => {
    if (!rawText) return;
    try {
      await navigator.clipboard.writeText(rawText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2200);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const scrollToHeadingByTitle = (title: string) => {
    setViewMode('editorial');
    setSearchQuery('');
    setTimeout(() => {
      const cleanKey = title.replace(/[َُِّْٰٔ]/g, '').slice(0, 18);
      const match = parsed.anchors.find((a) =>
        a.title.replace(/[َُِّْٰٔ]/g, '').includes(cleanKey)
      );
      if (match) {
        const el = document.getElementById(match.id);
        el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    }, 50);
  };

  const fontClass = scriptMode === 'nastaliq' ? 'font-nastaliq' : 'font-naskh';

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] font-naskh">
      {/* Three-zone editorial top bar */}
      <header className="sticky top-0 z-30 border-b border-[#E5DEC9] bg-[#FBF9F5]/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1320px] items-center justify-between gap-8 px-6 py-4">
          <a
            href="#top"
            className="font-nastaliq text-lg font-bold text-[#1C1917] whitespace-nowrap shrink-0"
          >
            بَہَارِ شَرِیْعَت — پہلا حصہ
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium text-[#57534E]">
            <a
              href="#toc-section"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              فہرستِ مضامین
            </a>
            <a
              href="#book-content"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              مکمل متن
            </a>
            <a
              href="#search-bar"
              className="hover:text-[#1C1917] hover:underline underline-offset-4 transition-colors whitespace-nowrap shrink-0"
            >
              تلاش
            </a>
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              disabled={loading || !rawText}
              className="inline-flex items-center gap-2 rounded-lg bg-[#14532D] px-4 py-2 text-xs font-medium text-white hover:bg-[#166534] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              <span>مکمل فائل ڈاؤن لوڈ (.txt)</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Container */}
      <main id="top" className="mx-auto max-w-[1320px] px-6 py-10">
        {/* Editorial Header Block */}
        <section className="border-b border-[#E5DEC9] pb-8 mb-8">
          <div className="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-6">
            <div>
              <p className="text-xs text-[#57534E] mb-3">
                مکمل کتاب کا خالص متن · پیراگراف کی صورت میں · بلا حاشیہ و حوالہ
              </p>
              <h1 className="font-nastaliq text-3xl sm:text-4xl font-bold text-[#1C1917] leading-relaxed">
                بَہَارِ شَرِیْعَت (پہلا حصہ)
              </h1>
              <p className="mt-2 text-base text-[#57534E]">
                مصنف: صدر الشریعہ بدر الطریقہ حضرت علامہ مولانا امجد علی اعظمی علیہ رحمۃ اللہ الغنی
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleCopy}
                disabled={loading || !rawText}
                className="inline-flex items-center gap-2 rounded-lg border border-[#D6CEBE] bg-[#F4EFE6] px-4 py-2.5 text-sm font-medium text-[#1C1917] hover:bg-[#EBE6DF] disabled:opacity-50 transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {copied ? <Check className="h-4 w-4 text-[#14532D]" /> : <Copy className="h-4 w-4" />}
                <span>{copied ? 'مکمل متن کاپی ہو گیا' : 'تمام متن کاپی کریں'}</span>
              </button>

              <a
                href="/bahar-e-shariat-hissa-1.txt"
                download="bahar-e-shariat-hissa-1.txt"
                className="inline-flex items-center gap-2 rounded-lg border border-[#14532D] bg-white px-4 py-2.5 text-sm font-medium text-[#14532D] hover:bg-[#14532D]/5 transition-colors whitespace-nowrap shrink-0"
              >
                <FileText className="h-4 w-4" />
                <span>واحد ٹیکسٹ فائل کھولیں (.txt)</span>
              </a>
            </div>
          </div>

          {!loading && !error && (
            <div className="mt-6 flex flex-wrap items-center gap-3 text-xs text-[#57534E] font-mono tabular-nums">
              <span>{parsed.toc.length} عنوانات</span>
              <span aria-hidden="true">·</span>
              <span>{parsed.blocks.length} پیراگراف و حصے</span>
              <span aria-hidden="true">·</span>
              <span>{parsed.wordCount.toLocaleString()} الفاظ</span>
              <span aria-hidden="true">·</span>
              <span>فائل: bahar-e-shariat-hissa-1.txt</span>
            </div>
          )}
        </section>

        {/* Reader Utility Bar */}
        <section
          id="search-bar"
          className="mb-8 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4 rounded-xl border border-[#E5DEC9] bg-[#F4EFE6]/70 p-4"
        >
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#78716C]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="کتاب کے متن میں لفظ یا موضوع تلاش کریں..."
              className="w-full rounded-lg border border-[#D6CEBE] bg-white py-2 pr-10 pl-9 text-sm text-[#1C1917] placeholder:text-[#78716C] focus:border-[#14532D] focus:outline-none"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="تلاش صاف کریں"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917] cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {/* View Mode */}
            <div className="flex items-center gap-1 rounded-lg bg-[#EBE6DF] p-1">
              <button
                type="button"
                onClick={() => setViewMode('editorial')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'editorial'
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                پیراگراف مطالعہ
              </button>
              <button
                type="button"
                onClick={() => setViewMode('raw')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  viewMode === 'raw'
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                مکمل خالص فائل
              </button>
            </div>

            {/* Script Mode */}
            <div className="flex items-center gap-1 rounded-lg bg-[#EBE6DF] p-1">
              <button
                type="button"
                onClick={() => setScriptMode('naskh')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  scriptMode === 'naskh'
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                نسخ رسم الخط
              </button>
              <button
                type="button"
                onClick={() => setScriptMode('nastaliq')}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  scriptMode === 'nastaliq'
                    ? 'bg-white text-[#1C1917] shadow-sm'
                    : 'text-[#57534E] hover:text-[#1C1917]'
                }`}
              >
                نستعلیق رسم الخط
              </button>
            </div>

            {/* Font Size Stepper */}
            <div className="flex items-center gap-1 rounded-lg border border-[#D6CEBE] bg-white px-2 py-1">
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.max(15, s - 2))}
                className="px-2 py-0.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                aria-label="فونٹ چھوٹا کریں"
              >
                A-
              </button>
              <span className="font-mono text-xs text-[#78716C] tabular-nums px-1">
                {fontSize}px
              </span>
              <button
                type="button"
                onClick={() => setFontSize((s) => Math.min(28, s + 2))}
                className="px-2 py-0.5 text-xs font-medium text-[#57534E] hover:text-[#1C1917] cursor-pointer"
                aria-label="فونٹ بڑا کریں"
              >
                A+
              </button>
            </div>
          </div>
        </section>

        {/* Loading & Error States */}
        {loading && (
          <div className="rounded-xl border border-[#E5DEC9] bg-white p-12 text-center text-[#57534E]">
            مکمل کتاب کا متن لوڈ ہو رہا ہے...
          </div>
        )}

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-8 text-center text-red-800">
            {error}
          </div>
        )}

        {/* Asymmetric 2-Column Editorial Layout */}
        {!loading && !error && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            {/* Sidebar: Interactive Topic Index (30%) */}
            <aside
              id="toc-section"
              className="lg:col-span-4 lg:sticky lg:top-24 rounded-xl border border-[#E5DEC9] bg-[#F4EFE6]/55 p-5 max-h-[75vh] overflow-y-auto"
            >
              <div className="flex items-center justify-between border-b border-[#E5DEC9] pb-3 mb-4">
                <h2 className="font-nastaliq text-lg font-bold text-[#1C1917] flex items-center gap-2">
                  <BookOpen className="h-4 w-4 text-[#14532D]" />
                  <span>فہرستِ مضامین</span>
                </h2>
                <span className="font-mono text-xs text-[#78716C] tabular-nums">
                  {parsed.toc.length}
                </span>
              </div>

              <ul className="space-y-1">
                {parsed.toc.map((entry, idx) => (
                  <li key={`${entry.num}-${idx}`}>
                    <button
                      type="button"
                      onClick={() => scrollToHeadingByTitle(entry.title)}
                      className="w-full flex items-baseline justify-between gap-3 rounded-lg px-2.5 py-2 text-right text-sm text-[#292524] hover:bg-white hover:text-[#14532D] transition-colors cursor-pointer"
                    >
                      <span className="leading-relaxed">
                        <span className="text-[#78716C] ml-1.5">{entry.num}۔</span>
                        {entry.title}
                      </span>
                      <span className="shrink-0 font-mono text-xs text-[#78716C] tabular-nums">
                        {entry.page}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </aside>

            {/* Main Reading Column (70%) */}
            <article
              id="book-content"
              className="lg:col-span-8 rounded-xl border border-[#E5DEC9] bg-white px-6 sm:px-10 py-10 shadow-xs"
            >
              {viewMode === 'raw' ? (
                <div>
                  <div className="flex items-center justify-between border-b border-[#E5DEC9] pb-4 mb-6">
                    <span className="text-sm font-medium text-[#57534E]">
                      خالص ٹیکسٹ فائل (bahar-e-shariat-hissa-1.txt)
                    </span>
                    <button
                      type="button"
                      onClick={handleDownload}
                      className="text-xs font-medium text-[#14532D] hover:underline cursor-pointer"
                    >
                      فائل محفوظ کریں
                    </button>
                  </div>
                  <pre
                    style={{ fontSize: `${Math.max(14, fontSize - 2)}px` }}
                    className={`whitespace-pre-wrap break-words ${fontClass} leading-[2.2] text-[#1C1917]`}
                  >
                    {searchQuery.trim()
                      ? rawText
                          .split('\n\n')
                          .filter((p) => p.includes(searchQuery.trim()))
                          .join('\n\n')
                      : rawText}
                  </pre>
                </div>
              ) : (
                <div className={`max-w-3xl mx-auto ${fontClass}`}>
                  {searchQuery.trim() && (
                    <div className="mb-6 pb-4 border-b border-[#E5DEC9] text-sm text-[#57534E]">
                      تلاش کے نتائج ({filteredBlocks.length} پیراگراف)
                    </div>
                  )}

                  {filteredBlocks.length === 0 ? (
                    <p className="py-12 text-center text-[#57534E]">
                      اس عبارت کے مطابق کوئی نتیجہ نہیں ملا۔
                    </p>
                  ) : (
                    <div className="space-y-6">
                      {filteredBlocks.map((block) => {
                        if (block.kind === 'toc' && block.tocEntries) {
                          return (
                            <div
                              key={block.id}
                              className="my-8 rounded-lg border border-[#E5DEC9] bg-[#FBF9F5] p-5"
                            >
                              <div className="grid grid-cols-[3rem_1fr_4.5rem] gap-3 border-b border-[#D6CEBE] pb-2 mb-2 text-xs font-bold text-[#57534E]">
                                <span>نمبر شمار</span>
                                <span>مضامین</span>
                                <span className="text-left">کتابی صفحہ</span>
                              </div>
                              <div className="divide-y divide-[#E5DEC9]/70">
                                {block.tocEntries.map((row, rIdx) => (
                                  <div
                                    key={`${row.num}-${rIdx}`}
                                    className="grid grid-cols-[3rem_1fr_4.5rem] gap-3 py-2 text-sm text-[#1C1917]"
                                  >
                                    <span className="text-[#57534E]">{row.num}</span>
                                    <span>{row.title}</span>
                                    <span className="text-left font-mono text-[#57534E]">
                                      {row.page}
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          );
                        }

                        if (block.kind === 'heading') {
                          return (
                            <h2
                              key={block.id}
                              id={block.id}
                              className="pt-8 pb-3 border-b border-[#E5DEC9] font-nastaliq text-2xl font-bold text-[#14532D] leading-loose scroll-mt-24"
                            >
                              {block.text}
                            </h2>
                          );
                        }

                        return (
                          <p
                            key={block.id}
                            style={{ fontSize: `${fontSize}px` }}
                            className={`text-[#1C1917] ${
                              scriptMode === 'nastaliq' ? 'leading-[2.6]' : 'leading-[2.15]'
                            }`}
                          >
                            {renderFormattedParagraph(block.text)}
                          </p>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </article>
          </div>
        )}
      </main>
    </div>
  );
}
