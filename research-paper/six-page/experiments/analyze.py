"""Extract the paper's measurements and original vector figures from MORPH logs."""
from pathlib import Path
from statistics import mean
import csv
import json
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
PROJECT = Path(sys.argv[1]).resolve() if len(sys.argv) > 1 else ROOT.parent
RAW = PROJECT / "docs/evaluation-results"

def load(name):
    path = RAW / (name + ".jsonl")
    text = path.read_bytes().decode("utf-16" if path.read_bytes()[:2] in [b"\xff\xfe",b"\xfe\xff"] else "utf-8-sig")
    return [(index,json.loads(line)) for index,line in enumerate(text.splitlines(),1) if line.strip()]

metrics = []
def record(key,value,unit,n,name,rows=None,criterion=""):
    metrics.append({"key":key,"value":value,"unit":unit,"n":n,
        "source":("docs/evaluation-results/"+name+".jsonl") if rows is not None and "/" not in name else name,
        "line_numbers":",".join(str(i) for i,_ in rows) if rows is not None else "",
        "criterion":criterion})

qa_labels = {
    "dev_pre":"baseline-live","dev_post":"revised-live-qa","hold_initial":"holdout-live",
    "ask_before":"ask-holdout-before","ask_after":"ask-holdout-after","ask_qwen3":"ask-qwen3-holdout"}
for key,name in qa_labels.items():
    rows=load(name)
    for mode in ("built-in","ollama"):
        a=[(i,x) for i,x in rows if x.get("task")=="ask" and x.get("mode")==mode]
        if not a: continue
        tag=key+"_"+mode.replace("-","")
        record(tag+"_success",sum(x.get("answerMatch") and x.get("citationMatch") for _,x in a),"cases",len(a),name,a,"Answer pattern and citation-page/quote checks both pass")
        record(tag+"_seconds",round(sum(x["milliseconds"] for _,x in a)/1000,3),"s",len(a),name,a,"Sum of recorded per-question times")
        valid=[(i,x) for i,x in a if x.get("expectedPages")]
        record(tag+"_retrieval",sum(bool(x.get("retrievalHit")) for _,x in valid),"cases",len(valid),name,valid,"Required page retrieval among answerable fixtures")
    v=[(i,x) for i,x in rows if x.get("task")=="verify"]
    if v: record(key+"_verify",sum(x["pass"] for _,x in v),"cases",len(v),name,v,"Exact standalone Verify label or ordered labels")

art_labels={"art_dev":"baseline-live","art_initial":"holdout-live","art_stage":"final-holdout-live",
    "art_before_social":"holdout-final-live","art_final":"holdout-after-social-live"}
for key,name in art_labels.items():
    a=[(i,x) for i,x in load(name) if x.get("task")=="transform"]
    for label,value,meaning in [
        ("returned",len(a),"Returned artifact rows"),
        ("model",sum(x["provider"]=="configured-llm" for _,x in a),"Configured LLM provider"),
        ("distinct",sum(not x["duplicates"] for _,x in a),"Exact normalized body uniqueness within this run"),
        ("mapped",sum(x["markerMapMatches"] for _,x in a),"Every emitted marker resolves to an indexed fact"),
        ("seconds",round(sum(x["milliseconds"] for _,x in a)/1000,3),"Sum of recorded per-artifact times")]:
        record(key+"_"+label,value,"s" if label=="seconds" else "drafts",len(a),name,a,meaning)

ocr=[]
for key,name in [("German original","full-page-ocr-baseline"),("German resized","full-page-ocr-resized"),
                 ("Hindi printed","hindi-printed-pages"),("Hindi handwritten","hindi-handwritten-pages")]:
    for i,x in load(name):
        q=x.get("quality",{})
        ocr.append({"group":key,"file":x.get("file"),"CER":x.get("characterErrorRate"),"WER":x.get("wordErrorRate"),
                    "seconds":round(x["milliseconds"]/1000,3),"status":q.get("status"),"warnings":" | ".join(q.get("warnings",[])),
                    "source":name+".jsonl","line":i})
        for m in ("CER","WER","seconds"):
            record(f'{name}_{i}_{m}',ocr[-1][m],"s" if m=="seconds" else "ratio",1,name,[(i,x)],"Recorded value; inspect timeout/quality separately")
for i,x in load("layout"):
    record("layout_"+str(i)+"_cer",x.get("cer"),"ratio",1,"layout",[(i,x)],"Normalized text error for synthetic fixture")
    record("layout_"+str(i)+"_bands",x.get("exactBandsFound"),"bands",x.get("bands"),"layout",[(i,x)],"Exact normalized band order diagnostic")
for key,v,unit,n,src,crit in [
    ("eng_photo_cer",0,"ratio",1,"docs/CAPSTONE-EVALUATION.md","Printed English phototest CER"),
    ("eng_euro_cer",.0194,"ratio",1,"docs/CAPSTONE-EVALUATION.md","Printed English eurotext CER"),
    ("eng_euro_wer",.1061,"ratio",1,"docs/CAPSTONE-EVALUATION.md","Printed English eurotext WER"),
    ("hi_lines_cer",.1361,"ratio",12,"docs/OCR-BENCHMARK.md","Historical Hindi line mean CER"),
    ("hi_lines_wer",.3667,"ratio",12,"docs/OCR-BENCHMARK.md","Historical Hindi line mean WER"),
    ("en_lines_cer",0,"ratio",3,"docs/OCR-BENCHMARK.md","Historical English line mean CER and WER"),
    ("layout_recovered_notebooks",24,"notebooks",1,"docs/CAPSTONE-EVALUATION.md","Recovered count with the page-one row citation"),
    ("hi_fast_warm_seconds",66.8,"s",1,"docs/CAPSTONE-EVALUATION.md","Documented warmed Fast mode Hindi draft"),
    ("hi_ollama_warm_seconds",35.7,"s",1,"docs/CAPSTONE-EVALUATION.md","Documented warmed shorter Ollama-mode Hindi draft"),
]:
    record(key,v,unit,n,src,None,crit)
for name,key,field,unit in [
    ("ask-stream-live","ttft","firstTokenMs","ms"),("ask-direct-probe","direct_ms","directMs","ms"),
    ("ask-direct-probe","provider_ms","pipelineMs","ms"),("ask-direct-probe","ram","totalRamGiB","GiB"),
    ("ask-assamese-cited-date","assamese_page","page","page"),("ask-cross-language-deadline","cross_language_page","retrieved","pages")]:
    rows=load(name)
    record(key,rows[0][1][field],unit,1,name,rows,"Single targeted runtime probe")
for name,key in [("ask-qwen3-article-rubric","article"),("ask-qwen3-memory-rubric","memory")]:
    rows=load(name)
    for m,f in [
        ("prompts",lambda x:True),("model",lambda x:x.get("provider")=="configured-llm"),
        ("no_cites",lambda x:not x.get("pageNumbers")),
        ("valid_locations",lambda x:bool(x.get("pageNumbers")) and x.get("citationLocationsValid"))]:
        record(key+"_"+m,sum(f(x) for _,x in rows),"prompts",len(rows),name,rows,"Descriptive rubric record; no independent semantic rating")

fresh_path = "experiments/built-in-conversation-replay.jsonl"
fresh = [(i,json.loads(line)) for i,line in enumerate((ROOT/fresh_path).read_text(encoding="utf-8-sig").splitlines(),1)]
record("replay_fixture_count",len(fresh),"cases",len(fresh),fresh_path,fresh,"Eligible cases in current built-in route")
record("replay_success",sum(x["answerMatch"] and x["citationCheck"] for _,x in fresh),
       "cases",len(fresh),fresh_path,fresh,"Joint answer-pattern and citation-location check")

def writecsv(path,rows):
    with path.open("w",encoding="utf8",newline="") as handle:
        writer=csv.DictWriter(handle,fieldnames=list(rows[0]))
        writer.writeheader()
        writer.writerows(rows)

def main():
    (ROOT/"evidence").mkdir(exist_ok=True)
    (ROOT/"figures").mkdir(exist_ok=True)
    writecsv(ROOT/"evidence/EXPERIMENTAL_RESULTS_TRACEABILITY.csv",metrics)
    writecsv(ROOT/"experiments/ocr_pages.csv",ocr)
    d={r["key"]:r["value"] for r in metrics}
    (ROOT/"experiments/measurements.json").write_text(json.dumps(d,indent=2,ensure_ascii=False),encoding="utf8")
    if "--no-figures" not in sys.argv:
        figures(d)

def figures(d):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt
    from matplotlib.patches import FancyBboxPatch, FancyArrowPatch
    plt.rcParams.update({"font.family":"DejaVu Sans","font.size":9,"pdf.fonttype":42,"axes.spines.top":False,"axes.spines.right":False})
    navy="#183756"
    teal="#087e83"
    grey="#5a6b7c"

    def save(fig,name):
        for ext in ("pdf","svg","png"):
            fig.savefig(ROOT/"figures"/(name+"."+ext),dpi=230,bbox_inches="tight",pad_inches=.07,facecolor="white")
        plt.close(fig)

    def diagram(name, items, arrows, height):
        fig,ax=plt.subplots(figsize=(7.1,height))
        ax.set(xlim=(0,10),ylim=(0,6))
        ax.axis("off")
        for label,x,y,w,h,fill in items:
            ax.add_patch(FancyBboxPatch((x,y),w,h,boxstyle="round,pad=0.035,rounding_size=0.10",
                facecolor=fill,edgecolor=navy,linewidth=.9))
            ax.text(x+w/2,y+h/2,label,color=navy,ha="center",va="center",fontsize=9.3,linespacing=1.18)
        for start,end in arrows:
            ax.add_patch(FancyArrowPatch(start,end,arrowstyle="-|>",mutation_scale=12,color=grey,linewidth=.9))
        save(fig,name)
    light="#e7f1f5"; accent="#e2f3f0"; neutral="#f2f4f7"
    diagram("architecture",[
        ("Files, pasted text,\npublic links",.10,4.55,2.0,.85,neutral),
        ("Parsing and OCR\nExtraction review",2.65,4.55,2.05,.85,light),
        ("Stored source, page chunks,\nfacts and evidence identifiers",5.25,4.55,4.55,.85,light),
        ("Understand\nRetrieve and answer",.2,2.54,2.8,.90,accent),
        ("Verify\nClaim and citation checks",3.6,2.54,2.8,.90,accent),
        ("Transform\nDraft and translate",7.0,2.54,2.8,.90,accent),
        ("Evidence inspection\nand conversation history",.2,.65,2.8,.9,neutral),
        ("Supported, partial,\ncontradicted or unknown",3.6,.65,2.8,.9,neutral),
        ("Edit, review,\nand export a version",7,.65,2.8,.9,neutral)
    ],[((2.10,4.97),(2.65,4.97)),((4.70,4.97),(5.25,4.97)),((7.50,4.54),(1.6,3.45)),
        ((7.52,4.54),(5,3.45)),((7.64,4.54),(8.4,3.45)),((1.6,2.53),(1.6,1.56)),((5,2.53),(5,1.56)),((8.4,2.53),(8.4,1.56))],3.9)
    diagram("conversation",[
        ("Question and authorized\nconversation / sources",.1,4.66,3.0,.83,neutral),
        ("Intent, mode and language\nwith bounded prior context",3.5,4.66,3.0,.83,light),
        ("General AI\nNo document context",7.0,4.66,2.9,.83,neutral),
        ("Targeted lexical or\noptional hybrid retrieval",.1,2.73,3.0,.88,accent),
        ("Global sampling and\noptional section-note pass",3.5,2.73,3.0,.88,accent),
        ("Reuse cited passages\nfor evidence / revision",7,2.73,2.9,.88,accent),
        ("Local inference or a labelled\nlimited evidence route",.7,.65,3.8,.9,light),
        ("Provisional stream and then a\nfinal checked, cited reply",5.4,.65,4.0,.9,light)
    ],[((3.12,5.07),(3.48,5.07)),((6.52,5.07),(6.98,5.07)),((4.7,4.62),(1.6,3.65)),((5,4.62),(5,3.65)),
        ((5.3,4.62),(8.4,3.65)),((1.6,2.70),(2.15,1.58)),((5,2.70),(3.10,1.58)),((8.4,2.70),(4.27,1.58)),((4.51,1.1),(5.39,1.1))],3.8)
    fig,axes=plt.subplots(1,2,figsize=(7.1,2.6),gridspec_kw={"width_ratios":[1.16,1]})
    labels=["Earlier grant","Library S1","Library S2","Library S3","Library S4"]
    keys=["art_dev","art_initial","art_stage","art_before_social","art_final"]
    x=list(range(len(keys)))
    axes[0].bar([i-.19 for i in x],[d[k+"_model"] for k in keys],width=.38,color=navy,label="Model drafts")
    axes[0].bar([i+.19 for i in x],[d[k+"_distinct"] for k in keys],width=.38,color=teal,label="Distinct bodies")
    axes[0].set(xticks=x,xticklabels=labels,ylim=(0,16),ylabel="Drafts (of 14)")
    axes[0].tick_params(axis="x",labelrotation=24)
    axes[0].legend(frameon=False,fontsize=7,loc="lower right")
    axes[1].bar(x,[d[k+"_seconds"] for k in keys],color=grey)
    axes[1].set(xticks=x,xticklabels=labels,ylim=(0,400),ylabel="Summed seconds")
    axes[1].tick_params(axis="x",labelrotation=24)
    for i,k in enumerate(keys): axes[1].text(i,d[k+"_seconds"]+5,format(d[k+"_seconds"],".0f"),ha="center",fontsize=7)
    fig.tight_layout()
    save(fig,"artifact_runs")
    groups=[x for x in ocr if x["group"] in ("German resized","Hindi printed","Hindi handwritten")]
    fig,ax=plt.subplots(figsize=(7.1,3.0))
    x=list(range(len(groups)))
    labels=[(re.search(r"(\d+)\.",row["file"]).group(1)) for row in groups]
    ax.bar([i-.18 for i in x],[row["CER"]*100 for row in groups],width=.36,color=navy,label="CER")
    ax.bar([i+.18 for i in x],[row["WER"]*100 for row in groups],width=.36,color=teal,label="WER")
    ax.set(xticks=x,xticklabels=labels,ylim=(0,110),ylabel="Normalized error (%)",xlabel="Sampled page identifier")
    ax.axvline(2.5,color="#b3bdc6",lw=.8)
    ax.axvline(5.5,color="#b3bdc6",lw=.8)
    for x,text in [(1,"German print"),(4,"Hindi print"),(7,"Hindi handwriting")]:
        ax.text(x,105,text,ha="center",fontsize=8,color=navy)
    ax.legend(frameon=False,loc="upper left",bbox_to_anchor=(0,-.26),ncol=2)
    fig.tight_layout()
    save(fig,"ocr_pages")

if __name__=="__main__":
    main()
