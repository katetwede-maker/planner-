#!/usr/bin/env python3
"""Add Pocket action items to Kate's Planner, encrypted.

The planner (index.html) holds the private key; inbox/pocket.json holds its public key ("key")
and the encrypted items. Only the planner can read them.

  python3 tools/pocket_inbox.py new ID [ID ...]   -> prints the IDs that have not been added yet
  python3 tools/pocket_inbox.py add items.json    -> encrypts and appends the items, prunes old ones
  python3 tools/pocket_inbox.py setkey CODE       -> sets the planner's connection code (public key)

items.json is a list of objects:
  {"id": "<Pocket actionItemId>", "title": "...", "section": "react|work|wellness|athletics|michael|inbox",
   "subtab": "hint or list of hints, e.g. [\"LDCT\", \"NSCLC\"]", "list": "optional section hint", "due": "YYYY-MM-DD or null",
   "today": false, "note": "short context · From <meeting>, <date>"}
"""
import base64, hashlib, json, os, sys, time

try:
    from cryptography.hazmat.primitives.asymmetric import ec
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.kdf.hkdf import HKDF
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
except ImportError:
    sys.exit('Install first: pip install cryptography')

INFO = b'kates-planner-pocket'
PATH = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'inbox', 'pocket.json')
KEEP_DAYS = 60
SECTIONS = {'react', 'work', 'wellness', 'athletics', 'michael', 'inbox'}


def h(item_id):
    return hashlib.sha256(('pocket:' + str(item_id)).encode()).hexdigest()


def load():
    with open(PATH) as f:
        return json.load(f)


def save(d):
    with open(PATH, 'w') as f:
        json.dump(d, f, indent=1)
        f.write('\n')


def encrypt(pub_b64, payload):
    peer = ec.EllipticCurvePublicKey.from_encoded_point(ec.SECP256R1(), base64.b64decode(pub_b64))
    eph = ec.generate_private_key(ec.SECP256R1())
    shared = eph.exchange(ec.ECDH(), peer)
    key = HKDF(algorithm=hashes.SHA256(), length=32, salt=None, info=INFO).derive(shared)
    iv = os.urandom(12)
    ct = AESGCM(key).encrypt(iv, json.dumps(payload).encode(), None)
    epk = eph.public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    b = lambda x: base64.b64encode(x).decode()
    return {'e': b(epk), 'iv': b(iv), 'ct': b(ct)}


def main():
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    cmd, args = sys.argv[1], sys.argv[2:]
    d = load()
    if cmd == 'setkey':
        base64.b64decode(args[0])
        d['key'] = args[0].strip()
        save(d)
        print('key set')
    elif cmd == 'new':
        have = {x['h'] for x in d.get('items', [])}
        for i in args:
            if h(i) not in have:
                print(i)
    elif cmd == 'add':
        if not d.get('key'):
            sys.exit('No connection code yet: the planner has not been linked.')
        with open(args[0]) as f:
            items = json.load(f)
        have = {x['h'] for x in d.get('items', [])}
        now = int(time.time() * 1000)
        n = 0
        for it in items:
            hid = h(it['id'])
            if hid in have or not str(it.get('title', '')).strip():
                continue
            payload = {k: it.get(k) for k in ('title', 'section', 'subtab', 'list', 'due', 'today', 'note')}
            if payload['section'] not in SECTIONS:
                payload['section'] = 'inbox'
            d.setdefault('items', []).append(dict(h=hid, at=now, **encrypt(d['key'], payload)))
            have.add(hid)
            n += 1
        cutoff = now - KEEP_DAYS * 86400000
        d['items'] = [x for x in d['items'] if x.get('at', now) >= cutoff]
        save(d)
        print('added', n)
    else:
        sys.exit(__doc__)


if __name__ == '__main__':
    main()
