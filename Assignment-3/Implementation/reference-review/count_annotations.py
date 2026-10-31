"""统计本人中文评注；保存分词结果供逐项复核。"""
import hashlib
import json
from pathlib import Path
import re
import sys

ROOT=Path(__file__).resolve().parents[3]
sys.path.insert(0,str(ROOT/'tmp/assignment2-wordcount-deps'))
import jieba

source=ROOT/'Assignment-2/docs/references/数据与查询_参考资料评注.md'
target=source.with_name('数据与查询_评注词数.json')
text=source.read_text(encoding='utf-8')
rows=[]
for match in re.finditer(r'<!-- annotation:(R\d+):start -->(.*?)<!-- annotation:\1:end -->',text,re.S):
    body=match[2].strip()
    tokens=[token for token in jieba.cut(body,cut_all=False,HMM=False)
            if re.search(r'[\u3400-\u9fffA-Za-z0-9]',token)]
    rows.append(dict(reference_id=match[1],word_count=len(tokens),
        within_200_300=200<=len(tokens)<=300,
        chinese_character_count=len(re.findall(r'[\u3400-\u9fff]',body)),
        body_sha256=hashlib.sha256(body.encode('utf-8')).hexdigest(),tokens=tokens))
dictionary=Path(jieba.__file__).with_name('dict.txt')
report=dict(method='jieba precise, cut_all=False, HMM=False; retain tokens containing CJK letters, Latin letters or digits',
    version=jieba.__version__,dictionary_sha256=hashlib.sha256(dictionary.read_bytes()).hexdigest(),
    source_sha256=hashlib.sha256(source.read_bytes()).hexdigest(),
    script_sha256=hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
    scope='中文分词篇幅核对，不作英文词数换算',annotations=rows)
target.write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n',encoding='utf-8')
for row in rows:print(f"{row['reference_id']}: {row['word_count']} tokens, range={row['within_200_300']}")
if len(rows)!=3 or not all(row['within_200_300'] for row in rows):sys.exit(1)
