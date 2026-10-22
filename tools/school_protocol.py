"""Parsers and RSA encoding used by normal official school authentication."""
import base64
import secrets
from html.parser import HTMLParser


class Page(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.forms = []
        self.current = None
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'form':
            self.current = {'attrs': values, 'fields': {}}
            self.forms.append(self.current)
        elif tag == 'input' and self.current is not None and values.get('name'):
            self.current['fields'][values['name']] = values.get('value', '')

    def handle_endtag(self, tag):
        if tag == 'form':
            self.current = None


class BuildingParser(HTMLParser):
    def __init__(self, source):
        super().__init__()
        self.active = False
        self.option = None
        self.buildings = []
        self.feed(source)

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        if tag == 'select':
            self.active = values.get('id') == 'lh'
        if tag == 'option' and self.active:
            self.option = {'value': values.get('value', ''), 'text': ''}

    def handle_data(self, text):
        if self.option is not None:
            self.option['text'] += text

    def handle_endtag(self, tag):
        if tag == 'option' and self.option is not None:
            self.buildings.append(self.option)
            self.option = None
        if tag == 'select':
            self.active = False


def encrypt_password(password, modulus, exponent):
    n = int.from_bytes(base64.b64decode(modulus), 'big')
    e = int.from_bytes(base64.b64decode(exponent), 'big')
    width = (n.bit_length() + 7) // 8
    message = password.encode('utf-8')
    padding_length = width - len(message) - 3
    if padding_length < 8:
        raise ValueError('Password exceeds RSA input length')
    padding = bytes(secrets.randbelow(255) + 1 for _ in range(padding_length))
    encoded = b'\x00\x02' + padding + b'\x00' + message
    encrypted = pow(int.from_bytes(encoded, 'big'), e, n)
    return base64.b64encode(encrypted.to_bytes(width, 'big')).decode('ascii')
