"""Hourly wage checks using the existing temporary-server browser harness."""
from playwright.sync_api import expect


def check_hourly(page, url):
    page.set_viewport_size({'width': 390, 'height': 844})
    assert page.request.post(url + '/api/attendance', data=dict(month='2024-05', work_days=1,
        daily_regular_hours=8.5, overtime_count=0)).status == 200
    page.reload()
    expect(page.locator('#saveStatus')).to_have_text('账本已加载')
    expect(page.locator('#hourlyRate')).to_have_value('35')
    page.locator('#hourlyDate').fill('2024-05-10')
    page.locator('#hourlyHours').fill('3')
    page.locator('#hourlyNote').fill('夹具辅助')
    page.locator('#hourlySubmit').click()
    expect(page.locator('#hourlyHours')).to_have_value('')
    expect(page.locator('#hourlySummary')).to_contain_text('105.00')
    expect(page.locator('#statHoursSub')).to_contain_text('总工时 8.5h')
    expect(page.locator('#statPaySub')).to_contain_text('大工 ¥105.00')

    page.locator('#hourlyHours').fill('2')
    page.locator('#hourlyRate').fill('40')
    page.locator('#hourlyNote').fill('第二条')
    page.locator('#hourlySubmit').click()
    expect(page.locator('#hourlySummary')).to_contain_text('185.00')
    first = page.locator('#hourlyRecords > div').filter(has_text='夹具辅助')
    second = page.locator('#hourlyRecords > div').filter(has_text='第二条')
    expect(first).to_contain_text('¥35/小时')
    second.get_by_role('button', name='编辑', exact=True).click()
    page.locator('#hourlyHours').fill('1')
    page.locator('#hourlySubmit').click()
    expect(page.locator('#hourlySummary')).to_contain_text('145.00')
    first.get_by_role('button', name='删除', exact=True).click()
    expect(page.locator('#hourlySummary')).to_contain_text('40.00')
    page.get_by_text('已删除大工（当前周期）', exact=True).click()
    page.locator('#deletedHourlyRecords').get_by_role('button', name='恢复', exact=True).click()
    expect(page.locator('#hourlySummary')).to_contain_text('145.00')

    def lost_response(route):
        assert route.fetch().status == 200
        route.abort()
    page.route('**/api/hourly', lost_response)
    page.locator('#hourlyHours').fill('1')
    page.locator('#hourlyRate').fill('35')
    page.locator('#hourlySubmit').click()
    expect(page.locator('#saveStatus')).to_contain_text('结果待确认')
    page.unroute('**/api/hourly', lost_response)
    page.reload()
    expect(page.locator('#saveStatus')).to_have_text('账本已加载')
    expect(page.locator('#pendingSubmissions')).to_contain_text('待确认大工')
    page.get_by_role('button', name='安全重试', exact=True).click()
    expect(page.locator('#pendingSubmissions')).to_be_hidden()
    expect(page.locator('#hourlySummary')).to_contain_text('180.00')
    assert len(page.request.get(url + '/api/data?month=2024-05').json()['hourly_records']) == 3
    page.locator('#monthLockButton').click()
    expect(page.locator('#monthLockStatus')).to_contain_text('已结算')
    expect(page.locator('#hourlyRecords button').first).to_be_disabled()
    with page.expect_download() as download:
        page.get_by_role('button', name='导出大工 CSV', exact=True).click()
    assert download.value.suggested_filename == 'wage-hourly-2024-05.csv'
    page.set_viewport_size({'width': 1280, 'height': 900})
    expect(page.locator('#hourlyHeading')).to_be_visible()
