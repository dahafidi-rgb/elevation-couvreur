from pathlib import Path
import base64,hashlib,re
root=Path(__file__).resolve().parent
def embed(match):
    mime,path=match.groups()
    raw=(root/path).read_bytes()
    return 'data:'+mime+';base64,'+base64.b64encode(raw).decode('ascii')
page=re.sub(r'@@([^:]+):(assets/[^@]+)@@',embed,(root/'panorama.template').read_text(encoding='utf-8'))
raw=page.encode('utf-8')
if hashlib.sha256(raw).hexdigest()!='a1be79b2e3f72899eccd9970ed7370ee1300d724fdec5b81cea3f16b08a0052f':
    raise ValueError('Les fichiers diffèrent de la version Panorama validée.')
(root/'Elevation-Panorama.html').write_bytes(raw)
