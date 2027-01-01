"""Ejaan Indonesia campur Sunda menjadi lambang bunyi untuk model Wikidepia/indonesian-tts (VITS, penutur Sunda dari OpenSLR 44)."""
import csv, re
EU = 'ə'  # model tidak punya bunyi /ɤ/; pepet paling dekat
# e taling pada kata yang sering dipakai di naskah dan tidak ada di kamus
TALING = dict(teh='teh', mah='mah', euy='əj', atuh='atuh', eta='eta', keneh='keneh', wae='waɛ', we='wɛ', teteh='teteh', teu='tə', nuhun='nuhun', sae='saɛ', kumaha='kumaha', meuni='məni', bade='bade', mere='mere', sareng='sarəŋ', henteu='həntə',
              hade='hade', bageur='bagər', geulis='gəlis', cenah='tʃenah', enya='əɲa', jeung='dʒəŋ', urang='uraŋ', heula='həla', geura='gəra', deui='dəj', nteu='ntə', sate='sate', es='ɛs', oke='oke', hape='hape', warga='warga', dodol='dodol', delman='dɛlman', asep='asɛp',
              rejeki='rədʒəki', rezeki='rəzəki', cape='tʃapɛ', capek='tʃapɛʔ', enak='ɛnaʔ', emang='ɛmaŋ', deh='dɛh', nih='nih', sih='sih', kok='koʔ', dong='doŋ', teman='təman', besar='bəsar', becak='bɛtʃaʔ', bengkel='bɛŋkɛl', hey='hej', eh='ɛh', heeh='həəh', neng='nɛŋ', aceng='atʃɛŋ', kresek='krɛsɛk', motor='motor', garut='ɡarut', punten='punten', kunaon='kunaɔn', naon='naɔn', saha='saha', abdi='abdi', aya='aja', henteuna='həntəna', baheula='bahəla', peuting='pətiŋ', beurang='bəraŋ', beunang='bənaŋ', kade='kade', gede='ɡəde', leutik='lətik', pohoeun='pɔhɔən')


def kamus(path):
    d = {}
    for r in csv.reader(open(path, encoding='utf8')):
        if len(r) >= 2:
            d[r[0].strip().lower()] = r[1].strip().lower()
    return d


ATURAN = [('ngg', 'ŋɡ'), ('ny', 'ɲ'), ('ng', 'ŋ'), ('sy', 'ʃ'), ('kh', 'x'), ('Ø', EU), ('c', 'tʃ'), ('j', 'dʒ'), ('y', 'j'), ('g', 'ɡ'), ('v', 'f'), ('q', 'k'), ('x', 'ks')]


def kata(w, D):
    if w in TALING:
        return TALING[w].replace('g', 'ɡ')
    w = w.replace('eu', 'Ø')
    if 'é' in w or 'è' in w:
        w = w.replace('é', 'E').replace('è', 'E').replace('e', 'ə')
    else:
        k = w if w in D else next((w[:-len(x)] for x in ('nya', 'kan', 'an', 'i', 'na', 'ku', 'mu', 'lah') if w.endswith(x) and w[:-len(x)] in D), None)
        if k:
            w = D[k].replace('ê', 'ə').replace('é', 'E').replace('e', 'E') + w[len(k):].replace('e', 'E')
        else:  # awalan hampir selalu pepet; sisanya taling
            w = re.sub('^(k|s|t|b|m|p|d)e(?=[a-z]{3})', lambda q: q[1] + 'ə', w).replace('e', 'E')
    out = w
    m = re.fullmatch(r'(.*[aiuoeEəØ])k', out)
    if m:
        out = m[1] + 'ʔ'
    for a, b in ATURAN:
        out = re.sub(a + '(?!ʒ)' if a == 'd' else a, b, out)
    out = re.sub('ai$', 'aɪ', out); out = re.sub('au$', 'aʊ', out)
    out = out.replace('E', 'e')
    return out


def lafal(t, D):
    t = t.lower().replace('-', ' ')
    t = re.sub(r'[…;:]', ',', t); t = re.sub(r'[“”"()]', '', t)
    out = re.sub(r"[a-zéè']+", lambda m: kata(m[0].replace("'", ''), D), t)
    out = re.sub(r'\s+', ' ', out).strip()
    return out if out[-1] in '.!?' else out + '.'
