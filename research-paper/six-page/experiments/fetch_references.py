"""Retrieve public bibliographic metadata for the sources used by the manuscript."""

from concurrent.futures import ThreadPoolExecutor
from html import unescape
from html.parser import HTMLParser
from pathlib import Path
import json
import re
import sys
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    "nomic": ("arxiv", "2402.01613"),
    "alce": ("acl", "2023.emnlp-main.398"),
    "factscore": ("acl", "2023.emnlp-main.741"),
    "ragas": ("acl", "2024.eacl-demo.16"),
    "lost": ("acl", "2024.tacl-1.9"),
    "convgqr": ("acl", "2023.acl-long.274"),
    "miracl": ("acl", "2023.tacl-1.63"),
    "nllb": ("doi", "10.1038/s41586-024-07335-x"),
    "fusion": ("doi", "10.1145/3596512"),
    "ocrbench": ("doi", "10.1007/s11432-024-4235-6"),
    "qwen25": ("arxiv", "2412.15115"),
    "qwen3": ("arxiv", "2505.09388"),
}

class Meta(HTMLParser):
    def __init__(self):
        super().__init__()
        self.data = {}

    def handle_starttag(self, tag, attributes):
        if tag != "meta":
            return
        values = dict(attributes)
        if values.get("name") and values.get("content"):
            self.data.setdefault(values["name"], []).append(values["content"])

def get(url):
    request = Request(url, headers={"User-Agent":"MORPH-academic-metadata/1.0"})
    with urlopen(request, timeout=18) as response:
        return response.read().decode("utf-8")

def clean(value):
    value = re.sub(r"<[^>]+>", "", unescape(value))
    return value.replace("&", r"\&").replace("%", r"\%").replace("_", r"\_").strip()

def entry(pair):
    key, (source, locator) = pair
    if source == "acl":
        url = "https://aclanthology.org/" + locator + "/"
        raw = get("https://aclanthology.org/" + locator + ".bib")
        bib = re.sub(r"^(@\w+\{)[^,]+,", r"\g<1>"+key+",",raw.strip(),count=1)
        # IEEEtran does not require the abstract in BibTeX. The published ACL entry supplies the metadata.
        bib = re.sub(r'\n\s*abstract\s*=\s*".*?"(?=\n\})',"",bib,flags=re.S)
        title = re.search(r'title\s*=\s*"([^"]+)',bib).group(1)
        return key,bib,url,title
    if source == "doi":
        url = "https://doi.org/" + locator
        info = json.loads(get("https://api.crossref.org/works/" + locator))["message"]
        title = info["title"][0]
        authors = [" ".join(filter(None,[a.get("given"),a.get("family") or a.get("name")])) for a in info["author"]]
        published = info.get("published") or info["issued"]
        year = published["date-parts"][0][0]
        venue = info["container-title"][0]
        kind, outlet = ("inproceedings","booktitle") if info["type"] == "proceedings-article" else ("article","journal")
        fields = {outlet:venue,"doi":locator}
        for source_field, bib_field in (("volume", "volume"), ("issue", "number"), ("article-number", "eid")):
            if info.get(source_field):
                fields[bib_field] = info[source_field]
        if info.get("page"):
            fields["pages"] = info["page"].replace("-","--")
    else:
        url = "https://arxiv.org/abs/" + locator
        parser = Meta()
        parser.feed(get(url))
        info = parser.data
        title = info["citation_title"][0]
        authors = info["citation_author"]
        year = "20" + locator[:2]
        kind = "misc"
        fields = {"howpublished":"arXiv:"+locator,"doi":"10.48550/arXiv."+locator}
    names = authors if len(authors) <= 12 else authors[:10] + ["others"]
    fields = {"author":" and ".join(names),"title":"{"+title+"}","year":str(year),**fields,"url":url}
    bib = "@"+kind+"{"+key+",\n"+",\n".join("  "+field+" = {"+clean(value)+"}" for field,value in fields.items())+"\n}"
    return key,bib,url,title

def main():
    output = {"selfrag": {
        "bib": """@inproceedings{selfrag,
  author = {Akari Asai and Zeqi Wu and Yizhong Wang and Avirup Sil and Hannaneh Hajishirzi},
  title = {{Self-RAG}: Learning to Retrieve, Generate, and Critique through Self-Reflection},
  booktitle = {International Conference on Learning Representations},
  year = {2024},
  url = {https://openreview.net/forum?id=hSyW5go0v8}
}""",
        "url": "https://openreview.net/forum?id=hSyW5go0v8",
        "title": "Self-RAG: Learning to Retrieve, Generate, and Critique through Self-Reflection",
    }}
    failures = {}
    with ThreadPoolExecutor(max_workers=10) as pool:
        jobs = {key:pool.submit(entry,(key,value)) for key,value in SOURCES.items()}
        for key,job in jobs.items():
            try:
                _,bib,url,title = job.result()
                output[key] = {"bib":bib,"url":url,"title":title}
                print(key,title)
            except Exception as exc:
                failures[key] = repr(exc)
                print(key,repr(exc),file=sys.stderr)
    (ROOT/"evidence").mkdir(exist_ok=True)
    (ROOT/"evidence"/"reference_metadata.json").write_text(json.dumps(output,ensure_ascii=False,indent=2),encoding="utf8")
    (ROOT/"evidence"/"reference_fetch_failures.json").write_text(json.dumps(failures,indent=2),encoding="utf8")

if __name__=="__main__":
    main()
