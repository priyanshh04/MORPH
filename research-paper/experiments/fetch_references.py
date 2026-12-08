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
    "rag": ("arxiv", "2005.11401"),
    "dpr": ("acl", "2020.emnlp-main.550"),
    "bm25": ("doi", "10.1561/1500000019"),
    "rrf": ("doi", "10.1145/1571941.1572114"),
    "beir": ("arxiv", "2104.08663"),
    "nomic": ("arxiv", "2402.01613"),
    "alce": ("acl", "2023.emnlp-main.398"),
    "factscore": ("acl", "2023.emnlp-main.741"),
    "fever": ("acl", "N18-1074"),
    "nli": ("acl", "N18-1101"),
    "summa": ("acl", "2020.acl-main.173"),
    "factcc": ("arxiv", "1910.12840"),
    "ragas": ("arxiv", "2309.15217"),
    "lost": ("arxiv", "2307.03172"),
    "selfrag": ("arxiv", "2310.11511"),
    "rgb": ("arxiv", "2309.01431"),
    "canard": ("acl", "D19-1605"),
    "qrecc": ("arxiv", "2010.04898"),
    "tydi": ("arxiv", "2003.05002"),
    "miracl": ("arxiv", "2210.09984"),
    "nllb": ("doi", "10.1038/s41586-024-07335-x"),
    "indic": ("arxiv", "2305.16307"),
    "layoutlm": ("arxiv", "1912.13318"),
    "docvqa": ("arxiv", "2007.00398"),
    "donut": ("arxiv", "2111.15664"),
    "tesseract": ("doi", "10.1109/ICDAR.2007.4376991"),
    "qwen25": ("arxiv", "2412.15115"),
    "qwen3": ("arxiv", "2505.09388"),
    "squad2": ("acl", "P18-2124"),
    "datasheets": ("arxiv", "1803.09010"),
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
    output = {}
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
