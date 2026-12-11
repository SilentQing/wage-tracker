from datetime import date, timedelta
from test_overtime import LedgerTestCase


class RushTests(LedgerTestCase):
    def estimate(self, **changes):
        data = dict(product='轴套', deadline=(date.today() + timedelta(days=2)).isoformat(),
                    gap=120, stock=20, scrap_percent=10, today_remaining=0)
        return self.client.post('/api/rush-estimate', json=data | changes)

    def test_batch_rate_stock_and_yield(self):
        with self.module.database(write=True) as conn:
            for age, qty, deleted in [(8, 500, 0), (5, 60, 0), (2, 40, 0), (2, 20, 0), (1, 999, 1)]:
                conn.execute('INSERT INTO records(record_date,part_name,quantity,deleted) VALUES (?,?,?,?)',
                             ((date.today() - timedelta(days=age)).isoformat(), '轴套', qty, deleted))
        r = self.estimate().json()
        self.assertEqual((r['samples'], r['historical'], r['recent']), (3, 20, 16))
        self.assertEqual((r['needed'], r['required'], r['capacity']), (112, 56, 32))
        self.assertEqual(self.estimate(stock=120).json()['needed'], 0)

    def test_missing_history_and_deadlines(self):
        r = self.estimate().json()
        self.assertIsNone(r['recent'])
        self.assertEqual(r['required'], 56)
        r = self.estimate(deadline=date.today().isoformat()).json()
        self.assertEqual(r['days'], 0)
        self.assertIsNone(r['required'])
        self.assertTrue(self.estimate(deadline=(date.today()-timedelta(days=1)).isoformat()).json()['overdue'])
        self.assertEqual(self.estimate(scrap_percent=100).status_code, 422)
