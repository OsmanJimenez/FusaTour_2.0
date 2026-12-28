from pathlib import Path
import io
import os
import argparse
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler
from functools import partial
from threading import Thread
from playwright.sync_api import sync_playwright, expect
from PIL import Image
class Spa(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass
    def do_GET(self):
        f=Path(self.translate_path(self.path))
        if not f.exists() and not f.suffix:self.path="/"
        return super().do_GET()
parser = argparse.ArgumentParser(description="Validate bundled Android web preview (not a real WebView).")
parser.add_argument('--width', type=int, choices=[320,390,768,1440])
parser.add_argument('--write-screenshots', action='store_true')
args = parser.parse_args()
project = Path(__file__).resolve().parent.parent
root = project / 'dist/fusatour-android-full/browser'
if not (root / 'index.html').exists():
    raise SystemExit('Run npm run build:android first')
s=ThreadingHTTPServer(('127.0.0.1',0),partial(Spa,directory=root))
Thread(target=s.serve_forever,daemon=True).start()
url='http://127.0.0.1:'+str(s.server_port)
screens = project / 'marketing/screenshots'
def capture(page,label):
    if not args.write_screenshots:
        return
    screens.mkdir(parents=True, exist_ok=True)
    Image.open(io.BytesIO(page.screenshot())).convert('RGB').save(screens/(label+'.webp'), quality=90)
def width_ok(page):
    view=page.evaluate('({client:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth})')
    assert view['scroll']<=view['client']+1,view
    return view
def assert_local(requests):
    external=set(x for x in requests if not x.startswith(url) and not x.startswith('data:') and not x.startswith('blob:'))
    assert not external,external
with sync_playwright() as pw:
    browser=pw.chromium.launch(executable_path=os.environ.get('PLAYWRIGHT_CHROMIUM_EXECUTABLE'),headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--enable-unsafe-swiftshader','--use-angle=swiftshader'])
    for width,height,mobile in [(320,640,True),(390,780,True),(768,1024,True),(1440,900,False)]:
      if args.width and width != args.width: continue
      for scheme in ['light','dark']:
        context=browser.new_context(viewport={'width':width,'height':height},device_scale_factor=2 if width==390 else 1,is_mobile=mobile,has_touch=mobile,color_scheme=scheme,reduced_motion='reduce')
        requests=[];errors=[]
        page=context.new_page()
        page.set_default_timeout(90000)
        page.on('pageerror',lambda e: errors.append(str(e)))
        page.on('request',lambda r:requests.append(r.url))
        page.route('**/*',lambda r:r.continue_() if r.request.url.startswith(url) or r.request.url.startswith(('data:','blob:')) else r.abort())
        page.goto(url+'/',wait_until='networkidle')
        page.locator('#hero-title').wait_for()
        assert page.locator('html').get_attribute('class').find('native-android')>=0
        assert ('dark' in page.locator('html').get_attribute('class').split())==(scheme=='dark')
        assert page.locator('canvas').count()>=1
        expect(page.locator('[data-fusa-ota-open]')).to_have_count(0)
        assert_local(requests)
        view=width_ok(page)
        if width==390 and scheme=='light':
          cta=page.locator('.hero-actions a').first.bounding_box()
          assert cta['y']+cta['height']<height-65,cta
          capture(page,'01-inicio')
          page.locator('.immersive-section').scroll_into_view_if_needed()
          page.locator('canvas').first.evaluate("el=>el.scrollIntoView({block:'center',behavior:'instant'})")
          capture(page,'02-panorama')
        page.locator('.hero-actions a').first.click()
        page.wait_for_url('**/categorias/')
        page.locator('.routes-intro h1').wait_for()
        width_ok(page)
        page.goto(url+'/ranking/',wait_until='networkidle')
        page.get_by_label('Buscar lugares').fill('Lucho')
        page.get_by_text('Monumento Lucho Herrera',exact=True).first.wait_for()
        if width==390 and scheme=='light':
          capture(page,'03-busqueda')
        page.goto(url+'/blog/monumento-lucho-herrera/',wait_until='networkidle')
        page.get_by_role('heading',name='Monumento Lucho Herrera').wait_for()
        expect(page.locator('iframe[src*="google.com"]')).to_have_count(0)
        assert_local(requests)
        page.get_by_role('button',name='Aumentar tamaño de lectura').click()
        expect(page.locator('.reader-scale')).to_have_text('110%')
        page.reload(wait_until='networkidle')
        expect(page.locator('.reader-scale')).to_have_text('110%')
        width_ok(page)
        if width==390 and scheme=='dark':
          capture(page,'04-ficha-oscura')
        # Map embed must be user-triggered, not an automatically requested third-party call.
        page.get_by_role('button',name='Mostrar mapa aquí').click()
        page.locator('iframe[src*="google.com"]').wait_for(state='attached')
        page.get_by_role('button',name='Ocultar mapa').click()
        expect(page.locator('iframe[src*="google.com"]')).to_have_count(0)
        # Map requests are intentionally blocked by test network route. No claim about Google rendering.
        assert not errors,errors
        print('PASS',width,scheme,view,'search, theme, panorama canvas, reader state, map opt-in',flush=True)
        context.close()
    browser.close()
