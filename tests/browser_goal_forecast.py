"""Income forecast checks against the temporary server used by browser_payroll."""
import calendar
from datetime import date, timedelta
from playwright.sync_api import expect


def check_goal_forecast(browser, url):
    page = browser.new_page(viewport={'width': 390, 'height': 844})
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    today = date.today()
    month = today.strftime('%Y-%m')
    days = calendar.monthrange(today.year, today.month)[1] - today.day
    product = '预测专用轴套'
    for name in (product, '预测无历史产品'):
        assert page.request.post(url + '/api/price', data=dict(part_name=name, unit_price=2.5)).ok
    for age, qty in [(8, 500), (5, 60), (2, 60)]:
        assert page.request.post(url + '/api/records', data=dict(
            record_date=(today - timedelta(days=age)).isoformat(), part_name=product,
            quantity=qty, unit_price=2.5)).ok
    assert page.request.put(url + '/api/monthly-goal', data=dict(
        month=month, target=8000, part_name=product, rest_days=0)).ok
    earned = page.request.get(url + '/api/data?month=' + month).json()['totals']['total_pay']
    page.goto(url)
    expect(page.locator('#saveStatus')).to_have_text('账本已加载')
    page.locator('#goalStock').fill('20')
    # Historical 20/day, blended with 20 stock over 2 days => 16/day.
    expected = earned + 50 + 16 * days * 2.5
    expect(page.locator('#goalForecastAmount')).to_have_text(f'¥{expected:.2f}')
    if days:
        expect(page.locator('#goalForecastDetails')).to_contain_text('16.00 件/天')
    expect(page.locator('#goalForecastDetails')).to_contain_text('库存 20 件 ¥50.00')
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#goalRest').fill(str(days))
    expect(page.locator('#goalForecastAmount')).to_have_text(f'¥{earned + 50:.2f}')
    expect(page.locator('#goalForecastDetails')).to_contain_text('剩余 0 个预测生产日')
    page.locator('#goalTarget').fill('1')
    expect(page.locator('#goalForecastDetails')).to_contain_text('预计达到目标')
    page.locator('#goalStock').fill('-1')
    expect(page.locator('#goalForecastAmount')).to_have_text('—')
    page.locator('#goalStock').fill('20')
    page.locator('#goalRest').fill('0')
    page.locator('#goalProduct').select_option('预测无历史产品')
    expect(page.locator('#goalStock')).to_have_value('')
    if days:
        expect(page.locator('#goalForecastAmount')).to_have_text('样本不足')
        page.route('**/api/rush-estimate', lambda route: route.fulfill(status=503))
        page.locator('#goalProduct').select_option(product)
        expect(page.locator('#goalForecastAmount')).to_have_text('暂无法估算')
        page.unroute('**/api/rush-estimate')
        page.locator('#goalStock').fill('20')
        expect(page.locator('#goalForecastAmount')).to_have_text(f'¥{expected:.2f}')
    page.set_viewport_size({'width': 1280, 'height': 900})
    expect(page.get_by_role('heading', name='按最近效率预计本月收入')).to_be_visible()
    assert page.evaluate('document.documentElement.scrollWidth <= innerWidth')
    page.locator('#monthSelect').select_option('2024-02')
    expect(page.locator('#goalForecastDetails')).to_contain_text('不再预测')
    page.locator('#monthSelect').select_option('ALL')
    expect(page.locator('#goalPanel')).to_be_hidden()
    assert not errors, errors
    page.close()
