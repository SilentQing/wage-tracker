const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const fs = require('node:fs');
const path = require('node:path');
const source = fs.readFileSync(path.join(__dirname, '../static/goals.js'), 'utf8');

function fixture() {
    const fields = {};
    const get = id => fields[id] ??= {
        dataset: {}, validity: {valid: true}, addEventListener() {},
        value: '', get valueAsNumber() { return Number(this.value); }
    };
    const tasks = [];
    const ctx = vm.createContext({
        document: {getElementById: get},
        currentState: {totals: {total_pay: 1000}, part_types: [{name: '轴', unit_price: 0.5}],
            reconciliation: {pending_prices: false}},
        localDateKey: () => '2026-12-28',
        setTimeout: fn => tasks.push(fn), clearTimeout() {},
        AbortController,
        fetch: async (_, options) => {
            const body = JSON.parse(options.body);
            assert.equal(body.product, '轴');
            assert.equal(body.today_remaining, 0);
            return {ok: true, json: async () => ctx.sample};
        },
        sample: {recent: 100, first: '2026-12-20', last: '2026-12-27', samples: 3}
    });
    vm.runInContext(source, ctx);
    get('goalForm').dataset.month = '2026-12';
    get('goalTarget').value = '900';
    get('goalProduct').value = '轴';
    get('goalRest').value = '1';
    get('goalStock').value = '20';
    return {ctx, fields, tasks};
}

test('includes stock once and deducts rest days even after reaching the goal', async () => {
    const {ctx, fields, tasks} = fixture();
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.goalForecastAmount.textContent, '¥1110.00');
    ctx.sample.last = ctx.localDateKey();
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.goalForecastAmount.textContent, '¥1110.00');
});

test('missing history and stale replies cannot overwrite a newer estimate', async () => {
    const {ctx, fields, tasks} = fixture();
    ctx.sample.recent = null;
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.goalForecastAmount.textContent, '样本不足');
    ctx.previewMonthlyGoal();
    fields.goalRest.value = '4';
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.goalForecastAmount.textContent, '¥1010.00');
    fields.goalForm.dataset.month = '2026-11';
    ctx.previewMonthlyGoal();
    assert.equal(fields.goalForecastAmount.textContent, '¥1000.00');
    assert.match(fields.goalForecastDetails.textContent, /不再预测/);
});
