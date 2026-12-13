import os, json, tempfile, subprocess, time, urllib.request, urllib.error
from pathlib import Path
from playwright.sync_api import sync_playwright, expect
tmp=tempfile.TemporaryDirectory()
file=Path(tmp.name)/'test.json'
port=3071
base=f'http://127.0.0.1:{port}'
env=dict(os.environ,PORT=str(port),DATA_FILE=str(file))
def request(path, method='GET', data=None, media='application/json', url=base):
    body=data if isinstance(data,bytes) else json.dumps(data).encode() if data is not None else None
    headers={'Content-Type':media} if body is not None and media else {}
    try:
        r=urllib.request.urlopen(urllib.request.Request(url+path,body,headers,method=method),timeout=4)
    except urllib.error.HTTPError as error:
        r=error
    with r: return r.status, json.load(r), r.headers
def boot():
    proc=subprocess.Popen(['node','server/index.mjs'],env=env,stdout=subprocess.DEVNULL)
    for i in range(40):
        try: request('/api/items'); return proc
        except OSError: time.sleep(.1)
    proc.terminate()
    raise Exception('API не запустился')
def post(n,item='item-a',**changes):
    return request('/api/bookings','POST',dict(itemId=item,name='Кира',email='test@example.com',quantity=n,**changes))
def cancel(id):
    return request('/api/bookings/'+id,'PATCH',{'status':'cancelled'})
def free(item):
    return request('/api/items/'+item)[1]['remaining']
subprocess.run(['node','server/seed.mjs'],env=env,check=True)
p=boot()
try:
    items=request('/api/items')[1]
    assert len(items)==12 and len({i['category'] for i in items})==3 and request('/api/bookings')[1]==[]
    assert (free('item-a'),free('item-b'))==(5,8)
    print('S01 API: каталог 12, 3 категории, начальные остатки 5/8; история пуста')
    code,a1,_=post(4)
    assert code==201 and free('item-a')==1
    assert post(1)[0]==201 and free('item-a')==0
    code,error,_=post(1)
    assert code==409 and error['error']['code']=='CAPACITY_EXCEEDED'
    assert post(3,'item-b')[0]==201 and free('item-b')==5
    assert cancel(a1['id'])[0]==200 and free('item-a')==4
    first=cancel(a1['id'])
    assert first[0]==200 and first[1]['status']=='cancelled' and free('item-a')==4
    assert post(2)[0]==201 and free('item-a')==2
    print('S06: последовательность приёмки пройдена, остатки 2/5')
    for status,name,r in [
       (400,'VALIDATION_ERROR',post('2')),
       (400,'VALIDATION_ERROR',post(6)),
       (400,'VALIDATION_ERROR',post(1,unexpected=True)),
       (404,'NOT_FOUND',post(1,'unknown')),
       (400,'INVALID_JSON',request('/api/bookings','POST',b'{')),
       (415,'UNSUPPORTED_MEDIA_TYPE',request('/api/bookings','POST',{} ,'text/plain')),
       (405,'METHOD_NOT_ALLOWED',request('/api/bookings','DELETE')),
    ]:
       assert (r[0],r[1]['error']['code'])==(status,name)
    assert len(request('/api/bookings')[1])==4
    print('S10: ошибки 400/404/405/415 без изменения файла')
    p.terminate();p.wait();p=boot()
    assert len(request('/api/bookings')[1])==4 and (free('item-a'),free('item-b'))==(2,5)
    print('S11 Node: четыре заявки сохранены после перезапуска, остатки 2/5')
    original=file.read_bytes()
    file.write_text('{')
    assert request('/api/items')[1]['error']['code']=='STORAGE_ERROR' and file.read_text()=='{'
    file.write_bytes(original)
    blocked=Path(str(file)+'.tmp')
    blocked.mkdir()
    assert post(1,'item-b')[0]==500
    assert file.read_bytes()==original
    blocked.rmdir()
    print('S12: повреждение файла и отказ записи дали 500, данные не затёрты')
    p.terminate();p.wait()
    subprocess.run(['node','server/seed.mjs'],env=env,check=True)
    p=boot()
    with sync_playwright() as pw:
        browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
        page=browser.new_page(viewport={'width':1280,'height':900})
        page_errors=[]
        page.on('pageerror', lambda error: page_errors.append(str(error)))
        page.goto(base)
        expect(page.locator('#catalog-status')).to_have_text('Найдено: 12')
        assert page.locator('#hero-mark').evaluate('el => el.complete && el.naturalWidth > 0')
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        page.locator('#cards item-card').first.get_by_role('button').focus()
        page.keyboard.press('Enter')
        expect(page.locator('#detail')).to_contain_text('Аполлон-11')
        page.screenshot(path='site/catalog.png')
        page.locator('#name').fill('Сохранить при фильтрации')
        page.locator('#query').fill('  вАлЛ ')
        page.locator('#category').select_option('documentary')
        expect(page.locator('#catalog-status')).to_contain_text('Ничего не найдено')
        expect(page.locator('#detail')).to_contain_text('Аполлон-11')
        expect(page.locator('#name')).to_have_value('Сохранить при фильтрации')
        page.locator('#category').select_option('animation')
        expect(page.locator('#catalog-status')).to_have_text('Найдено: 1')
        page.reload()
        expect(page.locator('#query')).to_have_value('  вАлЛ ')
        page.locator('#reset-filters').click()
        expect(page.locator('#catalog-status')).to_have_text('Найдено: 12')
        page.locator('#cards item-card').first.get_by_role('button').click()
        page.locator('#name').fill('Кира')
        page.locator('#email').fill('test@example.com')
        page.locator('#comment').fill('<b>пример</b>')
        for invalid in ['', '0', '2.5', '6']:
            page.locator('#quantity').fill(invalid)
            page.locator('#submit').click()
            expect(page.locator('#quantity-error')).to_contain_text('целое число')
        page.locator('#name').fill('   ')
        page.locator('#submit').click()
        expect(page.locator('#name-error')).to_contain_text('Введите имя')
        page.locator('#name').fill('Кира')
        page.locator('#email').fill('not-an-email')
        page.locator('#submit').click()
        expect(page.locator('#email-error')).to_contain_text('Введите адрес')
        page.locator('#email').fill('test@example.com')
        page.locator('#quantity').fill(' 2 ')
        page.locator('#save').click()
        page.reload()
        expect(page.locator('#quantity')).to_have_value(' 2 ')
        expect(page.locator('#detail')).to_contain_text('Аполлон-11')
        def storage_error_test(route):
            if route.request.method=='POST':
                route.fulfill(status=500, json={'error':{'code':'STORAGE_ERROR','message':'Ошибка записи (тест)'}})
            else:
                route.continue_()
        page.route('**/api/bookings', storage_error_test)
        page.locator('#form').evaluate('f => f.requestSubmit()')
        expect(page.locator('#form-status')).to_have_text('Ошибка записи (тест)')
        expect(page.locator('#name')).to_have_value('Кира')
        page.unroute('**/api/bookings', storage_error_test)
        def offline_test(route):
            if route.request.method=='POST':
                route.abort()
            else:
                route.continue_()
        page.route('**/api/bookings', offline_test)
        page.locator('#form').evaluate('f => f.requestSubmit()')
        expect(page.locator('#form-status')).to_contain_text('Нет связи')
        expect(page.locator('#submit')).to_be_disabled()
        page.locator('#refresh').click()
        expect(page.locator('#submit')).to_be_enabled()
        expect(page.locator('#name')).to_have_value('Кира')
        page.unroute('**/api/bookings', offline_test)
        # Замедляем POST, но запись остаётся реальной. Завершаем один GET ошибкой после POST.
        posts=[]
        def intercept(route):
            if route.request.method=='POST':
                posts.append(route.request.url)
                response=route.fetch()
                time.sleep(.25)
                route.fulfill(response=response)
            else:
                route.continue_()
        page.route('**/api/bookings',intercept)
        page.route('**/api/items', lambda route: route.fulfill(status=500, json={'error':{'message':'Проверка отказа GET'}}))
        page.locator('#form').evaluate('f => { f.requestSubmit(); f.requestSubmit() }')
        expect(page.locator('#form-status')).to_contain_text('Заявка сохранена, но')
        assert len(posts)==1
        page.unroute('**/api/items')
        page.unroute('**/api/bookings')
        page.locator('#refresh').click()
        expect(page.locator('#bookings li')).to_have_count(1)
        expect(page.locator('#bookings li')).to_contain_text('<b>пример</b>')
        assert page.locator('#bookings b').count()==0
        page.reload()
        expect(page.locator('#bookings li')).to_contain_text('<b>пример</b>')
        expect(page.locator('#quantity')).to_have_value('1')
        page.locator('#name').fill('Удаляемый черновик')
        page.locator('#save').click()
        expect(page.locator('#storage-status')).to_have_text('Черновик сохранён на этом устройстве.')
        page.locator('#clear').click()
        page.reload()
        expect(page.locator('#name')).to_have_value('')
        expect(page.locator('#bookings li')).to_have_count(1)
        page.evaluate("localStorage.setItem('cinemaclub:draft','{'); sessionStorage.setItem('cinemaclub:filters','{'); localStorage.setItem('unrelated','keep')")
        page.reload()
        expect(page.locator('#storage-status')).to_contain_text('Не удалось восстановить')
        expect(page.locator('#bookings li')).to_have_count(1)
        assert page.evaluate("localStorage.getItem('unrelated')")=='keep'
        page.evaluate("localStorage.removeItem('cinemaclub:draft'); sessionStorage.removeItem('cinemaclub:filters')")
        page.reload()
        expect(page.locator('#bookings li')).to_have_count(1)
        page.set_viewport_size({'width':360,'height':780})
        assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
        assert page.evaluate('''() => {
          const card = document.querySelector('item-card')
          const host = card.parentElement
          let count = 0
          let id
          host.addEventListener('item-select', e => { count++; id = e.detail }, { passive: true })
          for (let i = 0; i < 3; i++) {
            card.remove()
            host.prepend(card)
          }
          card.shadowRoot.querySelector('button').click()
          return count === 1 && id === 'item-a'
        }''')
        page.locator('#query').focus()
        page.keyboard.press('Tab')
        expect(page.locator('#category')).to_be_focused()
        page.keyboard.press('Tab')
        expect(page.locator('#reset-filters')).to_be_focused()
        page.locator('.history').scroll_into_view_if_needed()
        page.locator('.history').screenshot(path='site/mobile.png')
        page.get_by_role('button',name='Отменить заявку: Аполлон-11').click()
        expect(page.locator('#bookings li')).to_contain_text('Отменена')
        blocked_page = browser.new_page()
        blocked_page.add_init_script('''(() => {
          const unavailable = () => { throw new DOMException('blocked', 'SecurityError') }
          Storage.prototype.getItem = unavailable
          Storage.prototype.setItem = unavailable
          Storage.prototype.removeItem = unavailable
        })()''')
        blocked_page.goto(base)
        expect(blocked_page.locator('#catalog-status')).to_have_text('Найдено: 12')
        expect(blocked_page.locator('#storage-status')).to_contain_text('Не удалось восстановить')
        blocked_page.locator('#query').fill('ВАЛЛ')
        expect(blocked_page.locator('#catalog-status')).to_have_text('Найдено: 1')
        blocked_page.locator('#save').click()
        expect(blocked_page.locator('#storage-status')).to_contain_text('Не удалось сохранить')
        assert not page_errors,page_errors
        print('Chromium: S01-S05, S07-S09 (перехват отказов), S13, часть S14 (Tab, Enter, 360/1280, переподключение без дублей); отмена подтверждена')
        browser.close()
finally:
    p.terminate()
    p.wait()
