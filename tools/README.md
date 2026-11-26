# tools/
- qstruct.py  : parser (flat PDF text -> m / s / ar / hd / tl / op / kind). Needs `pip install wordninja` (optional).
- build.py    : reads all_raw.json (dump of the six datasets) and writes structured.json.
- publish.py  : writes structured questions back into the pages / uppcs-data.js.
Run order: dump data -> build.py -> publish.py. The browser side is qview.js.
