# Writes site/pages/SLUG.jsonld (a FAQPage) from the page's own questions: every <h3> and the <p> after it, from
# <h2 id="questions"> to the end of the page, so the JSON-LD says exactly what the page says (qa/site.py checks it).
# For the guides whose JSON-LD is only their FAQ; traitors-at-home (HowTo too) and the home page are kept by hand.
#   python3 tools/faq-jsonld.py christmas-party-games office-christmas-party-games …
import html, json, pathlib, re, sys

def text(s):
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", s))).strip()

for slug in sys.argv[1:]:
    page = pathlib.Path("site/pages") / (slug + ".html")
    src = page.read_text(encoding="utf-8")
    faq = src[src.index('<h2 id="questions">'):]
    pairs = re.findall(r"<h3>(.*?)</h3>\s*<p>(.*?)</p>", faq, re.S)
    if not pairs: sys.exit(f"{slug}: no questions found")
    ld = {"@context": "https://schema.org", "@type": "FAQPage", "mainEntity": [
        {"@type": "Question", "name": text(q), "acceptedAnswer": {"@type": "Answer", "text": text(a)}} for q, a in pairs]}
    page.with_suffix(".jsonld").write_text(json.dumps(ld, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{slug}: {len(pairs)} questions")
