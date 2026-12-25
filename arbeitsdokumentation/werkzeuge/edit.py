import sys, io
class F:
    """Datei mit exakten, gezählten Ersetzungen (bricht ab, wenn eine Stelle nicht genau einmal vorkommt)."""
    def __init__(self, path):
        self.path = path
        self.s = open(path, encoding='utf-8').read()
    def rep(self, a, b, n=1):
        c = self.s.count(a)
        assert c == n, f"{self.path}: erwartet {n}, gefunden {c}: {a[:90]!r}"
        self.s = self.s.replace(a, b)
        return self
    def save(self):
        open(self.path, 'w', encoding='utf-8').write(self.s)
