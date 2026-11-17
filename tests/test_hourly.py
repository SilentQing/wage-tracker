import copy
from concurrent.futures import ThreadPoolExecutor
from test_overtime import LedgerTestCase


class HourlyTests(LedgerTestCase):
    def payload(self, key='hourly-request-0001', **changes):
        return dict(id=key, work_date='2024-02-10', hours='3', hourly_rate='35', note='=大工备注') | changes

    def add(self, **changes):
        response = self.client.post('/api/hourly', json=self.payload(**changes))
        self.assertEqual(response.status_code, 200, response.text)
        return response.json()['id']

    def test_three_hours_income_without_extra_work_hours_and_mixed_pay(self):
        self.client.post('/api/attendance', json=dict(month='2024-02', work_days=1, daily_regular_hours=8.5, overtime_count=0))
        self.add()
        totals = self.data()['totals']
        self.assertEqual((totals['hourly_pay'], totals['total_hours'], totals['total_pay'], totals['hourly_wage']), (105, 8.5, 105, 12.35))
        self.client.post('/api/records', json=dict(record_date='2024-02-10', part_name='其他时段计件', quantity=10, unit_price=2))
        self.mark('2024-02-10')
        self.client.put('/api/attendance-bonus', json=dict(month='2024-02', awarded=True))
        data = self.data()
        self.assertEqual((data['totals']['total_pay'], data['totals']['total_hours']), (235, 11))
        self.assertEqual(data['reconciliation']['difference'], 235)
        self.assertEqual(self.data('ALL')['totals']['hourly_pay'], 105)

    def test_daily_mode_and_hourly_only_month(self):
        self.add()
        self.assertIn('2024-02', self.data('ALL')['months'])
        self.assertEqual(self.data()['totals']['regular_hours'], 8)  # Legacy inference, one work date.
        self.client.put('/api/daily-attendance', json={'month': '2024-02'})
        self.assertEqual(self.data()['totals']['total_hours'], 29 * 8.5)
        self.client.put('/api/leave', json=dict(work_date='2024-02-10', hours=4.25))
        self.assertEqual(self.data()['totals']['total_hours'], 29 * 8.5 - 4.25)

    def test_price_snapshots_rounding_edit_delete_restore_and_locks(self):
        first = self.add()
        second = self.add(key='hourly-request-0002', hours='1', hourly_rate='40')
        self.assertEqual(self.data()['totals']['hourly_pay'], 145)
        self.client.delete('/api/hourly/' + first)
        self.assertEqual(self.data()['totals']['hourly_pay'], 40)
        self.client.post('/api/hourly/' + first + '/restore')
        self.assertEqual(self.data()['totals']['hourly_pay'], 145)
        self.client.put('/api/month-lock', json=dict(month='2024-02', locked=True))
        for method, path, payload in [('post', '/api/hourly', self.payload(key='hourly-request-0003')),
                                      ('put', '/api/hourly/' + first, self.payload()), ('delete', '/api/hourly/' + first, None),
                                      ('post', '/api/hourly/' + first + '/restore', None)]:
            self.assertEqual(getattr(self.client, method)(path, **({'json': payload} if payload else {})).status_code, 409)
        self.client.put('/api/month-lock', json=dict(month='2024-02', locked=False))
        self.client.put('/api/month-lock', json=dict(month='2024-03', locked=True))
        self.assertEqual(self.client.put('/api/hourly/' + first, json=self.payload(work_date='2024-03-10')).status_code, 409)
        self.assertEqual(self.client.put('/api/hourly/' + second, json=self.payload(hours='3', hourly_rate='0.335')).status_code, 200)
        self.assertEqual(self.data()['totals']['hourly_pay'], 106.01)

    def test_validation_daily_limit_and_restore_limit(self):
        for changes in [dict(hours='0'), dict(hours='25'), dict(hours='NaN'), dict(hourly_rate='-1'), dict(hourly_rate='Infinity'), dict(work_date='2099-01-01')]:
            self.assertIn(self.client.post('/api/hourly', json=self.payload(**changes)).status_code, [400, 422])
        first = self.add(hours='20')
        self.assertEqual(self.client.post('/api/hourly', json=self.payload(key='hourly-request-0002', hours='5')).status_code, 400)
        self.client.delete('/api/hourly/' + first)
        self.add(key='hourly-request-0002', hours='5')
        self.assertEqual(self.client.post('/api/hourly/' + first + '/restore').status_code, 400)

    def test_retry_cancel_and_deleted_do_not_duplicate(self):
        payload = self.payload()
        with ThreadPoolExecutor(max_workers=2) as pool:
            responses = list(pool.map(lambda _: self.client.post('/api/hourly', json=payload), range(2)))
        self.assertTrue(all(response.status_code == 200 for response in responses))
        self.assertEqual(len(self.data()['hourly_records']), 1)
        self.assertEqual(self.client.post('/api/hourly', json={**payload, 'hours': '4'}).status_code, 409)
        self.client.delete('/api/hourly/' + payload['id'])
        self.assertEqual(self.client.post('/api/hourly', json=payload).json()['deleted'], 1)
        self.assertEqual(self.data()['totals']['hourly_pay'], 0)
        epoch = self.data()['submission_epoch']
        self.client.post('/api/submissions/hourly/hourly-request-0002/cancel', params={'epoch': epoch})
        self.assertEqual(self.client.post('/api/hourly', json=self.payload(key='hourly-request-0002')).status_code, 409)

    def test_backup_exports_and_old_backup_compatibility(self):
        self.add()
        backup = self.client.get('/api/backup').json()
        self.assertEqual(self.client.post('/api/restore/preview', json=backup).status_code, 200)
        self.client.delete('/api/hourly/hourly-request-0001')
        self.assertEqual(self.client.post('/api/restore', json=backup).status_code, 200)
        self.assertEqual(self.data()['totals']['hourly_pay'], 105)
        for kind in ['hourly', 'statement']:
            csv = self.client.get('/api/export', params=dict(month='2024-02', kind=kind)).content.decode('utf-8-sig')
            self.assertIn('105.00', csv)
            self.assertIn("'=大工备注", csv)
        broken = copy.deepcopy(backup)
        broken['tables']['hourly_records'][0]['hours'] = '25'
        self.assertEqual(self.client.post('/api/restore', json=broken).status_code, 422)
        backup['tables'].pop('hourly_records')
        self.assertEqual(self.client.post('/api/restore', json=backup).status_code, 200)
        self.assertEqual(self.data()['totals']['hourly_pay'], 0)
