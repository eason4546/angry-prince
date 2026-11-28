#!/usr/bin/env python3
"""產生遊戲資產：
1. 台灣國語語音 (edge-tts, zh-TW 神經語音) → audio/*.mp3 + js/audio-manifest.js
2. 注音破音字 IVS 標記 → js/zhuyin.js
3. 注音粉圓字型子集 → fonts/bpmf-huninn-sub.woff2
用法：python3 tools/build_assets.py [--no-audio] [--no-font]
"""
import asyncio, hashlib, json, os, re, ssl, subprocess, sys
from collections import OrderedDict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
BPMF = '/home/claude/buttaiwan/bpmfvs'

# ---------- 讀取遊戲資料 ----------
DATA = json.loads(subprocess.check_output(
    ['node', '-e', 'global.window={};process.stdout.write(JSON.stringify(require(process.argv[1])))',
     os.path.join(ROOT, 'js', 'data.js')]))

VOICES = {
    'n': dict(voice='zh-TW-HsiaoChenNeural', rate='-8%', pitch='+0Hz'),    # 旁白
    'g': dict(voice='zh-TW-HsiaoChenNeural', rate='+0%', pitch='+12Hz'),   # 星星亮亮
    'e': dict(voice='zh-TW-HsiaoYuNeural', rate='+4%', pitch='+28Hz'),     # 艾迪
    'k': dict(voice='zh-TW-YunJheNeural', rate='+0%', pitch='-8Hz'),       # 國王
    'm': dict(voice='zh-TW-YunJheNeural', rate='-18%', pitch='-18Hz'),     # 老鼠爺爺
}

def collect():
    items = OrderedDict()
    def add(who, t):
        if t: items[(who, t)] = 1
    for s in DATA['intro']: add(s['who'], s['t'])
    for p in DATA['story']:
        add('n', p['title'])
        for s in p['seg']: add(s['who'], s['t'])
    for s in DATA['lessons']: add(s['who'], s['t'])
    for lv in DATA['levels']:
        add('g', lv['intro']); add('n', lv['name'])
    for r in DATA['order']:
        add('g', r['title'])
        for c in r['cards']: add('n', c['t'])
    for q in DATA['quiz']:
        add('n', q['q'])
        for a in q['a']: add('n', a)
    for s in DATA['solve']:
        add('n', s['eddie']); add('n', s['king'])
        for a in s['a']: add('n', a)
    f = DATA['solveFinal']; add('g', f['q']); add('g', f['why'])
    for a in f['a']: add('n', a)
    for c in DATA['calmSort']: add('n', c['t'])
    for k, v in DATA['calmLines'].items(): add('g', v)
    for m in DATA['memory']: add('n', m['t'])
    for t in DATA['tell']:
        add('g', t['start'])
    for k, v in DATA['lines'].items():
        if isinstance(v, list):
            for x in v: add('g', x)
        else: add('g', v)
    add('g', '好棒！'); add('g', '這一句是好好說。'); add('g', '這一句是吵架。')
    add('n', '好好說'); add('n', '吵架')
    add('g', '哪一個是兩個人都開心的好辦法？')
    return list(items.keys())

def key(who, t): return who + '|' + t
def fname(who, t): return hashlib.sha1(key(who, t).encode()).hexdigest()[:12] + '.mp3'

async def tts_all(items):
    import certifi
    certifi.where = lambda: '/root/.ccr/ca-bundle.crt'
    import edge_tts, edge_tts.communicate as ec
    ec._SSL_CTX = ssl.create_default_context(cafile='/root/.ccr/ca-bundle.crt')
    outdir = os.path.join(ROOT, 'audio'); os.makedirs(outdir, exist_ok=True)
    sem = asyncio.Semaphore(4)
    async def one(who, t):
        path = os.path.join(outdir, fname(who, t))
        if os.path.exists(path) and os.path.getsize(path) > 1000: return
        v = VOICES[who]
        spoken = t.replace('——', '，').replace('《', '').replace('》', '')
        async with sem:
            for attempt in range(3):
                try:
                    c = edge_tts.Communicate(spoken, v['voice'], rate=v['rate'], pitch=v['pitch'])
                    await c.save(path)
                    if os.path.getsize(path) > 1000: return
                except Exception as e:
                    print('retry', t, e)
                await asyncio.sleep(1.5)
            print('FAILED', who, t)
    await asyncio.gather(*[one(w, t) for w, t in items])
    manifest = {key(w, t): fname(w, t) for w, t in items
                if os.path.exists(os.path.join(outdir, fname(w, t)))}
    with open(os.path.join(ROOT, 'js', 'audio-manifest.js'), 'w') as f:
        f.write('window.AUDIO = ' + json.dumps(manifest, ensure_ascii=False, indent=0) + ';\n')
    # 清掉沒用到的舊檔
    used = set(manifest.values())
    for fn in os.listdir(outdir):
        if fn.endswith('.mp3') and fn not in used: os.remove(os.path.join(outdir, fn))
    print('audio files:', len(manifest))

# ---------- 注音破音字 ----------
def load_poyin():
    # 讀音順序以字型的 phonic_table_Z 為準（IVS 第 n 讀音），詞例取自 poyin_db
    pats = {}
    for line in open(os.path.join(BPMF, 'ime', 'poyin_db.txt'), encoding='utf-8'):
        m = re.match(r'^\[(.)\]\s+(\S+)\s*(.*)$', line.rstrip('\n'))
        if not m: continue
        ch, rd, p = m.groups()
        pats[(ch, rd)] = [x for x in p.split('/') if x]
    db = OrderedDict()
    for line in open(os.path.join(BPMF, 'phonetic', 'phonic_table_Z.txt'), encoding='utf-8'):
        cols = line.rstrip('\n').split('\t')
        if len(cols) < 5: continue
        ch, rds = cols[0], cols[3:]
        db[ch] = [(rd, pats.get((ch, rd), [])) for rd in rds if rd]
    return db

# 本故事中需要手動指定的讀音（字, 前後文片段, 讀音）
MANUAL = [
    ('著', '帶著', '˙ㄓㄜ'), ('著', '住著', '˙ㄓㄜ'), ('著', '唱著', '˙ㄓㄜ'),
    ('得', '氣得', '˙ㄉㄜ'), ('得', '變得', '˙ㄉㄜ'), ('得', '記得', '˙ㄉㄜ'), ('得', '覺得', '˙ㄉㄜ'),
    ('得', '說得', '˙ㄉㄜ'), ('得', '玩得', '˙ㄉㄜ'), ('得', '得到', 'ㄉㄜˊ'),
    ('地', '一秒地', '˙ㄉㄜ'), ('地', '開心地', '˙ㄉㄜ'), ('地', '笑嘻嘻地', '˙ㄉㄜ'),
    ('了', '了', '˙ㄌㄜ'),
    ('背', '背心', 'ㄅㄟˋ'),
    ('覺', '睡覺', 'ㄐㄧㄠˋ'), ('覺', '覺得', 'ㄐㄩㄝˊ'),
    ('好', '好好說', 'ㄏㄠˇ'),
    ('樂', '遊樂園', 'ㄌㄜˋ'), ('樂', '快樂', 'ㄌㄜˋ'),
    ('還', '還跑', 'ㄏㄞˊ'), ('還', '還是', 'ㄏㄞˊ'),
    ('長', '長', 'ㄔㄤˊ'),
    ('一', '一', 'ㄧ'),
    ('便', '方便', 'ㄅㄧㄢˋ'),
    ('相', '互相', 'ㄒㄧㄤ'),
    ('喝', '喝', 'ㄏㄜ'),
    ('重', '重新', 'ㄔㄨㄥˊ'),
    ('只', '只想', 'ㄓˇ'), ('只', '只吃', 'ㄓˇ'), ('只', '只穿', 'ㄓˇ'),
    ('場', '進場', 'ㄔㄤˇ'),
    ('為', '因為', 'ㄨㄟˋ'), ('為', '為什麼', 'ㄨㄟˋ'),
    ('教', '教', 'ㄐㄧㄠ'),
    ('差', '差一點', 'ㄔㄚ'),
    ('分', '分一分', 'ㄈㄣ'), ('分', '一分一秒', 'ㄈㄣ'),
    ('轉', '轉折', 'ㄓㄨㄢˇ'),
    ('答', '答應', 'ㄉㄚ'), ('應', '答應', '˙ㄧㄥ'),
    ('答', '答對', 'ㄉㄚˊ'), ('答', '答案', 'ㄉㄚˊ'),
    ('嘻', '嘻', 'ㄒㄧ'),
    ('冒', '冒險', 'ㄇㄠˋ'), ('冒', '冒出', 'ㄇㄠˋ'), ('冒', '冒煙', 'ㄇㄠˋ'), ('冒', '感冒', 'ㄇㄠˋ'),
    ('漂', '漂亮', 'ㄆㄧㄠˋ'),
    ('數', '數到', 'ㄕㄨˇ'),
    ('空', '空', 'ㄎㄨㄥ'),
    ('看', '看', 'ㄎㄢˋ'),
    ('個', '一個', '˙ㄍㄜ'), ('個', '兩個', '˙ㄍㄜ'), ('個', '這個', '˙ㄍㄜ'), ('個', '哪一個', '˙ㄍㄜ'),
    ('擇', '選擇', 'ㄗㄜˊ'),
    ('處', '好處', 'ㄔㄨˋ'),
    ('切', '一切', 'ㄑㄧㄝˋ'),
    ('乾', '乾淨', 'ㄍㄢ'),
    ('行', '不行', 'ㄒㄧㄥˊ'),
    ('倒', '倒', 'ㄉㄠˋ'),
    ('都', '人都會', 'ㄉㄡ'), ('都', '都', 'ㄉㄡ'),
    ('得', '得', '˙ㄉㄜ'), ('地', '地', '˙ㄉㄜ'),
    ('和', '和', 'ㄏㄜˊ'),
    ('蛋', '蛋', 'ㄉㄢˋ'),
]

def annotate(text, db, report):
    out = []
    for i, ch in enumerate(text):
        out.append(ch)
        if ch not in db or len(db[ch]) < 2: continue
        readings = [r for r, _ in db[ch]]
        chosen, best_len, how = 0, 0, 'default'
        # 手動規則優先（最長片段）
        for c, frag, rd in MANUAL:
            if c != ch or rd not in readings: continue
            j = frag.find(ch)
            while j != -1:
                s = i - j
                if s >= 0 and text[s:s + len(frag)] == frag and len(frag) + 100 > best_len:
                    chosen, best_len, how = readings.index(rd), len(frag) + 100, 'manual'
                j = frag.find(ch, j + 1)
        if how != 'manual':
            for idx, (rd, pats) in enumerate(db[ch]):
                for p in pats:
                    w = p.replace('*', ch)
                    j = p.find('*')
                    s = i - j
                    if s >= 0 and text[s:s + len(w)] == w and len(w) > best_len:
                        chosen, best_len, how = idx, len(w), 'db'
        if chosen > 0: out.append(chr(0xE01E0 + chosen))
        report.setdefault((ch, readings[chosen], how), set()).add(text[max(0, i - 3):i + 4])
    return ''.join(out)

def all_display_strings():
    s = set()
    def walk(x):
        if isinstance(x, str):
            if re.search(r'[一-鿿]', x): s.add(x)
        elif isinstance(x, list): [walk(y) for y in x]
        elif isinstance(x, dict): [walk(y) for y in x.values()]
    walk(DATA)
    # 介面文字（從 game.js / index.html 抓引號內中文）
    for fn in ['js/game.js', 'index.html']:
        p = os.path.join(ROOT, fn)
        if os.path.exists(p):
            src = open(p, encoding='utf-8').read()
            for m in re.finditer(r"'([^'\n]*[一-鿿][^'\n]*)'|\"([^\"\n]*[一-鿿][^\"\n]*)\"|>([^<>\n]*[一-鿿][^<>\n]*)<", src):
                t = next(g for g in m.groups() if g)
                s.add(t)
    return s

def build_zhuyin():
    db = load_poyin()
    report = {}
    zy = {}
    strings = all_display_strings()
    for t in sorted(strings):
        a = annotate(t, db, report)
        if a != t: zy[t] = a
    with open(os.path.join(ROOT, 'js', 'zhuyin.js'), 'w') as f:
        f.write('window.ZY = ' + json.dumps(zy, ensure_ascii=False) + ';\n')
    with open(os.path.join(ROOT, 'tools', 'polyphone_report.txt'), 'w') as f:
        for (ch, rd, how), ctx in sorted(report.items()):
            f.write(f'{ch} {rd} [{how}]  ' + ' | '.join(sorted(ctx)[:6]) + '\n')
    return strings

def build_font(strings):
    chars = set()
    for t in strings: chars |= set(t)
    chars |= set('0123456789０１２３４５６７８９，。！？、：；「」『』《》（）…—～★☆')
    chars = ''.join(sorted(c for c in chars if ord(c) > 0x2000 or c.isalnum()))
    os.makedirs(os.path.join(ROOT, 'fonts'), exist_ok=True)
    txt = os.path.join(ROOT, 'tools', '_chars.txt')
    open(txt, 'w', encoding='utf-8').write(chars)
    out = os.path.join(ROOT, 'fonts', 'bpmf-huninn-sub.woff2')
    subprocess.check_call([sys.executable, '-m', 'fontTools.subset',
        os.path.join(BPMF, 'fonts', 'BpmfHuninn-Regular.ttf'),
        f'--text-file={txt}', '--unicodes=U+E01E0-E01EF',
        '--layout-features=*', '--flavor=woff2', f'--output-file={out}',
        '--no-hinting', '--desubroutinize'])
    print('font', os.path.getsize(out) // 1024, 'KB,', len(chars), 'chars')
    out2 = os.path.join(ROOT, 'fonts', 'huninn-sub.woff2')
    subprocess.check_call([sys.executable, '-m', 'fontTools.subset',
        os.path.join(BPMF, 'srcfonts', 'Huninn-Regular.ttf'),
        f'--text-file={txt}', '--layout-features=*', '--flavor=woff2', f'--output-file={out2}',
        '--no-hinting', '--desubroutinize'])
    print('font2', os.path.getsize(out2) // 1024, 'KB')

if __name__ == '__main__':
    strings = build_zhuyin()
    if '--no-font' not in sys.argv: build_font(strings)
    if '--no-audio' not in sys.argv: asyncio.run(tts_all(collect()))
