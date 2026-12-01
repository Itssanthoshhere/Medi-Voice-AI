"""
Build the retrieval corpus (lib/rag/corpus.json) from the MedlinePlus health-topics XML.

MedlinePlus is published by the U.S. National Library of Medicine. Download the XML from
https://medlineplus.gov/xml.html (file: mplus_topics_YYYY-MM-DD.xml) and run:

  python scripts/rag/build_corpus.py path/to/mplus_topics_YYYY-MM-DD.xml

Each topic summary is cleaned to plain text and split into short, self-contained chunks.
"""
import html, json, os, re, sys
import xml.etree.ElementTree as ET

CHUNK_MIN, CHUNK_MAX = 80, 170  # words


def to_text(fragment):
    s = fragment
    s = re.sub(r"(?i)<\s*li[^>]*>", "\n- ", s)
    s = re.sub(r"(?i)</\s*(p|ul|ol|h\d|div)\s*>|<\s*br\s*/?>", "\n\n", s)
    s = re.sub(r"<[^>]+>", "", s)
    s = html.unescape(s)
    s = re.sub(r"[ \t\xa0]+", " ", s)
    return re.sub(r"\n{3,}", "\n\n", s).strip()


def chunk(text):
    blocks = [b.strip() for b in re.split(r"\n\s*\n", text) if b.strip()]
    out, cur = [], []
    for b in blocks:
        words = len(" ".join(cur + [b]).split())
        if cur and words > CHUNK_MAX:
            out.append("\n".join(cur)); cur = []
        cur.append(b)
        if len(" ".join(cur).split()) >= CHUNK_MIN and b.startswith("- ") is False:
            out.append("\n".join(cur)); cur = []
    if cur:
        if out and len(" ".join(cur).split()) < 30:
            out[-1] += "\n" + "\n".join(cur)  # avoid a tiny orphan chunk
        else:
            out.append("\n".join(cur))
    return out


def main(path, out_path):
    root = ET.parse(path).getroot()
    chunks, topics = [], 0
    for t in root.iter("health-topic"):
        if t.get("language") != "English":
            continue
        summary = t.findtext("full-summary") or ""
        text = to_text(summary)
        if len(text.split()) < 20:
            continue
        topics += 1
        also = [a.text.strip() for a in t.findall("also-called") if a.text]
        for i, c in enumerate(chunk(text)):
            chunks.append(dict(id=f"{t.get('id')}-{i}", title=t.get("title"), url=t.get("url"), also=also, text=c))
    corpus = dict(source="MedlinePlus (U.S. National Library of Medicine)", generated=root.get("date-generated"),
                  topics=topics, chunks=chunks)
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    with open(out_path, "w", encoding="utf8") as f:
        json.dump(corpus, f, ensure_ascii=False, separators=(",", ":"))
    words = [len(c["text"].split()) for c in chunks]
    print(f"{topics} topics -> {len(chunks)} chunks; words/chunk min {min(words)} median {sorted(words)[len(words)//2]} max {max(words)}")
    print(f"wrote {out_path} ({os.path.getsize(out_path)/1e6:.1f} MB)")


if __name__ == "__main__":
    here = os.path.dirname(os.path.abspath(__file__))
    main(sys.argv[1], os.path.join(here, "..", "..", "lib", "rag", "corpus.json"))
