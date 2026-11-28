import shutil
import urllib.parse
import urllib.request
from pathlib import Path

from fontTools.ttLib import TTFont

FONTS_DIR = Path('fonts')

# Popular Google Fonts and the weights downloaded for each
CATALOG = {
    'Poppins': [400, 500, 600, 700, 800],
    'Montserrat': [400, 500, 600, 700, 800, 900],
    'Inter': [400, 500, 600, 700, 800],
    'Roboto': [400, 500, 700, 900],
    'Open Sans': [400, 600, 700, 800],
    'Lato': [400, 700, 900],
    'Oswald': [400, 500, 600, 700],
    'Raleway': [400, 500, 600, 700, 800],
    'Nunito': [400, 600, 700, 800, 900],
    'Rubik': [400, 500, 600, 700, 800],
    'Work Sans': [400, 500, 600, 700, 800],
    'DM Sans': [400, 500, 600, 700],
    'Manrope': [400, 500, 600, 700, 800],
    'Plus Jakarta Sans': [400, 500, 600, 700, 800],
    'Outfit': [400, 500, 600, 700, 800],
    'Urbanist': [400, 500, 600, 700, 800],
    'Kanit': [400, 500, 600, 700, 800],
    'Sora': [400, 500, 600, 700, 800],
    'Barlow Condensed': [400, 500, 600, 700, 800],
    'Source Sans 3': [400, 600, 700, 900],
    'Fredoka': [400, 500, 600, 700],
    'Baloo 2': [400, 500, 600, 700, 800],
    'Playfair Display': [400, 500, 600, 700, 800, 900],
    'Merriweather': [400, 700, 900],
    'Bebas Neue': [400],
    'Anton': [400],
    'Bangers': [400],
    'Luckiest Guy': [400],
    'Archivo Black': [400],
    'Lobster': [400],
    'Pacifico': [400],
    'Permanent Marker': [400],
}


def read_info(path):
    # Read family name, weight, and italic flag from a font file
    try:
        font = TTFont(str(path), lazy=True)
        names = font['name']
        family = names.getDebugName(16) or names.getDebugName(1)
        os2 = font['OS/2']
        weight = getattr(os2, 'usWeightClass', 400)
        italic = bool(getattr(os2, 'fsSelection', 0) & 1)
    except Exception:
        return None
    return {'family': family, 'weight': weight, 'italic': italic, 'file': path.name,
            'url': '/fonts/' + urllib.parse.quote(path.name)}


def list_installed():
    result = []
    for path in sorted(FONTS_DIR.glob('*.[to]tf')):
        info = read_info(path)
        if info:
            result.append(info)
    return result


def download_google_font(family):
    weights = CATALOG[family]
    query = urllib.parse.quote_plus(family) + ':wght@' + ';'.join(str(w) for w in weights)
    url = 'https://fonts.googleapis.com/css2?family=' + query + '&display=swap'
    # A non-browser user agent makes Google return TTF files instead of WOFF2
    request = urllib.request.Request(url, headers={'User-Agent': 'curl/8.0'})
    css = urllib.request.urlopen(request, timeout=30).read().decode('utf-8')
    FONTS_DIR.mkdir(exist_ok=True)
    saved = set()
    for block in css.split('@font-face')[1:]:
        weight = int(block.split('font-weight:')[1].split(';')[0].split()[0])
        font_url = block.split('url(')[1].split(')')[0]
        if not font_url.endswith('.ttf'):
            raise ValueError('Google returned a non-TTF font: ' + font_url)
        if weight in saved:
            continue
        data = urllib.request.urlopen(font_url, timeout=60).read()
        (FONTS_DIR / ('%s-%d.ttf' % (family.replace(' ', ''), weight))).write_bytes(data)
        saved.add(weight)
    if not saved:
        raise ValueError('No font files found in the response')


def import_font(path):
    source = Path(path).expanduser()
    if source.suffix.lower() not in ('.ttf', '.otf'):
        raise ValueError('Only .ttf and .otf files are supported')
    FONTS_DIR.mkdir(exist_ok=True)
    target = FONTS_DIR / source.name
    shutil.copy(source, target)
    info = read_info(target)
    if info is None:
        target.unlink()
        raise ValueError('Not a valid font file')
    return info
