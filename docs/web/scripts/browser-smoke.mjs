import { chromium, webkit } from 'playwright'
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, resolve, sep } from 'node:path'
import assert from 'node:assert/strict'
const root = resolve('.output/public')
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm', '.svg': 'image/svg+xml', '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff': 'font/woff', '.woff2': 'font/woff2' }
const server = createServer(async (req, res) => {
  try {
    const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname)
    let file = resolve(root, '.' + pathname)
    if (file !== root && !file.startsWith(root + sep)) throw new Error('Invalid path')
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html')
    res.setHeader('Content-Type', mime[extname(file)] || 'application/octet-stream')
    res.end(await readFile(file))
  } catch { res.statusCode = 404; res.end('Not found') }
})
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
let browser
try {
  const browserType = process.env.BROWSER === 'webkit' ? webkit : chromium
  const editorOnly = process.env.EDITOR_ONLY === 'true'
  const fontOnly = process.env.FONT_ONLY === 'true'
  const fullSuite = !editorOnly && !fontOnly
  browser = await browserType.launch(browserType === chromium ? {
    ...(process.env.CHROME_EXECUTABLE ? { executablePath: process.env.CHROME_EXECUTABLE } : {}),
    args: ['--no-sandbox'],
  } : {})
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, colorScheme: 'light' })
  const errors = []
  const failed = []
  page.on('pageerror', error => errors.push(error.message))
  page.on('response', response => { if (response.status() >= 400) failed.push([response.status(), response.url()]) })
  const base = 'http://127.0.0.1:' + server.address().port
  async function visit(path) {
    // Hard navigations should not interrupt Nuxt's background payload fetches.
    await page.waitForLoadState('networkidle')
    await page.goto(base + path)
    await page.locator('h1').waitFor()
    await page.waitForLoadState('networkidle')
  }
  async function ready() {
    await page.locator('.laycraft-item').first().waitFor()
    await page.waitForFunction(() => !document.querySelector('.loading-preview'))
  }
  async function verifyFonts() {
    await visit('/docs/content/')
    await ready()
    await page.locator('[data-laycraft-id="note"]').dblclick()
    const textarea = page.getByRole('textbox',{name:'Edit text'})
    await textarea.fill('Edited')
    await textarea.press('Control+Enter')
    assert.ok(await page.getByText('Edited',{exact:true}).isVisible())
    await page.locator('[data-laycraft-id="note"]').click({button:'right'})
    assert.ok(await page.getByText('Text color',{exact:true}).isVisible())
    const font = page.getByLabel('Font', { exact: true })
    const size = page.getByLabel('Text size', { exact: true })
    await font.waitFor()
    assert.equal(await size.inputValue(), '20')
    assert.ok(await font.locator('option').count() >= 6)
    assert.ok(await font.locator('option[value^="file:"]').count() > 0)
    await font.selectOption('ja-mincho')
    await page.waitForFunction(() => getComputedStyle(document.querySelector('.note')).fontFamily.includes('Noto Serif JP'))
    await font.selectOption({ label: 'Lato Regular' })
    // Assert the actual bundled TTF is loaded, not just a changed CSS value.
    const selectedFont = await page.waitForFunction(() => {
      const family = getComputedStyle(document.querySelector('.note')).fontFamily.split(',')[0].trim().replace(/^["']|["']$/g, '')
      return family.startsWith('LaycraftFont_') &&
        [...document.fonts].some(face => face.family.replace(/^["']|["']$/g, '') === family && face.status === 'loaded') ? family : false
    })
    const family = await selectedFont.jsonValue()
    await font.press('Escape')
    await page.locator('[data-laycraft-id="note"]').dblclick()
    await page.getByRole('textbox', { name: 'Edit text' }).waitFor()
    assert.ok(await page.getByRole('textbox', { name: 'Edit text' }).evaluate((el, family) =>
      getComputedStyle(el).fontFamily.includes(family), family))
    await page.getByRole('textbox', { name: 'Edit text' }).press('Control+Enter')
  }
  if (fullSuite) {
    await visit('/')
    await ready()
    assert.equal(await page.locator('.laycraft-item').count(), 5)
  }
  if (!fontOnly) {
    await visit('/docs/get-started/')
    await ready()
    await page.getByRole('button',{name:'Code',exact:true}).click()
    assert.ok(await page.locator('.example-code').isVisible())
    assert.ok((await page.locator('.example-code pre').innerText()).includes('LaycraftCanvas'))
    await page.getByRole('button',{name:'Preview',exact:true}).click()
    const a = page.locator('[data-laycraft-id="a"]')
    const first = await a.boundingBox()
    await page.mouse.move(first.x+first.width/2,first.y+first.height/2)
    await page.mouse.down()
    await page.mouse.move(first.x+first.width/2+85,first.y+first.height/2+25,{steps:1})
    await page.mouse.up()
    assert.ok((await a.boundingBox()).x > first.x+30)
    await page.getByRole('button',{name:'Reset example'}).click()
    await page.waitForTimeout(200)
    assert.ok(Math.abs((await a.boundingBox()).x-first.x)<2)
    // Trackpad-style event bursts: capture loss, final release outside the
    // canvas, physical cancellation with invalid coordinates, and no release.
    for (const end of ['lostcapture', 'cancel', 'missing-release']) {
      const before = await a.boundingBox()
      const zoom = await page.locator('.laycraft-world').evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a)
      await page.evaluate(({ before, end, zoom }) => {
        const canvas = document.querySelector('.laycraft-canvas')
        const x = before.x + before.width / 2
        const y = before.y + before.height / 2
        function send(target, type, clientX, clientY, buttons) {
          target.dispatchEvent(new PointerEvent(type, {
            bubbles: true, cancelable: true, pointerId: 42,
            pointerType: 'mouse', button: 0, buttons, clientX, clientY,
          }))
        }
        send(canvas, 'pointerdown', x, y, 1)
        send(canvas, 'pointermove', x + 40 * zoom, y + 20 * zoom, 1)
        if (end === 'lostcapture') {
          send(canvas, 'lostpointercapture', 0, 0, 1)
          send(document.body, 'pointerup', x + 80 * zoom, y + 40 * zoom, 0)
        } else if (end === 'cancel') {
          send(canvas, 'pointercancel', 0, 0, 0)
        } else {
          send(document.body, 'pointermove', x + 200, y + 200, 0)
        }
      }, { before, end, zoom })
      await page.waitForFunction(({ x, dx, tolerance }) => {
        const item = document.querySelector('[data-laycraft-id="a"]')
        return Math.abs(item.getBoundingClientRect().x - x - dx) < tolerance
      }, { x: before.x, dx: (end === 'lostcapture' ? 80 : 40) * zoom, tolerance: 10 * zoom })
      // A single undo returns to the start of the interrupted gesture.
      await page.locator('.laycraft-canvas').press('Control+z')
      await page.waitForFunction(x => Math.abs(
        document.querySelector('[data-laycraft-id="a"]').getBoundingClientRect().x - x
      ) < 2, before.x)
    }
  }
  if (fullSuite) {
    await visit('/docs/core/')
    await page.getByRole('button',{name:'Move A +30'}).waitFor()
    await page.getByRole('button',{name:'Move A +30'}).click()
    assert.ok((await page.locator('.demo-caption').innerText()).includes('x: 75'))
    await page.getByRole('button',{name:'Rotate A +15°'}).click()
    assert.ok((await page.locator('.demo-caption').innerText()).includes('rotation: 15'))
    await visit('/docs/world/')
    await ready()
    await page.getByRole('button',{name:'+' ,exact:true}).click()
    await page.getByRole('button',{name:'Fit',exact:true}).click()
    await visit('/docs/transforms/')
    await ready()
    await page.getByRole('button',{name:'Move +30'}).click()
    assert.ok((await page.locator('.demo-caption').innerText()).includes('x: 170'))
    await page.getByRole('button',{name:'Undo',exact:true}).click()
    assert.ok((await page.locator('.demo-caption').innerText()).includes('x: 140'))
    await visit('/docs/layers/')
    await ready()
    await page.getByRole('button',{name:'A to front'}).click()
    assert.ok((await page.locator('.demo-caption').innerText()).includes('A: 0'))
    await verifyFonts()

    await visit('/docs/upload/')
    await page.locator('input[type=file]:enabled').waitFor()
    await page.locator('input[type=file]').setInputFiles({
      name:'sample.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><rect width="100" height="100" fill="teal"/></svg>')
    })
    await page.locator('.laycraft-item img').waitFor()
    await visit('/docs/scenes/')
    await ready()
    await page.getByRole('button',{name:'Export JSON'}).click()
    const json = await page.getByRole('textbox',{name:'Scene JSON'}).inputValue()
    assert.ok(JSON.parse(json).objects.length===2)
    await page.getByRole('button',{name:'Import JSON'}).click()
    await visit('/docs/api/')
    assert.ok(await page.getByRole('heading',{name:'API reference'}).isVisible())
    await page.getByRole('textbox',{name:'Find a guide'}).fill('world')
    await page.locator('.search-results').getByText('World and viewport').click()
    await page.getByRole('heading',{name:'Configure the world and viewport'}).waitFor()
    await page.setViewportSize({width:390,height:844})
    await visit('/')
    await ready()
    await page.getByRole('button',{name:'Toggle navigation'}).click()
    assert.ok(await page.locator('.sidebar').isVisible())
    await page.locator('.sidebar').getByText('Install and create').click()
    await page.getByRole('heading',{name:'Install and create a canvas'}).waitFor()
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1))

  }
  if (fontOnly) await verifyFonts()
  await page.waitForLoadState('networkidle')
  assert.deepEqual(errors,[])
  assert.deepEqual(failed,[])
  console.log(fontOnly ? 'Font regression passed: native selector, system families, file-backed font, text editor.' : editorOnly
    ? 'Editor regression passed: Wasm, fast drags, capture loss, cancellation, missing release, undo.'
    : 'Browser smoke passed: Wasm, editor actions, upload, JSON, navigation, mobile layout.')
} finally {
  await browser?.close()
  server.close()
}
