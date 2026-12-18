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
        currentState: {totals: {total_pay: 1000}, part_types: [{name: '轴', unit_price: 0.5}]},
        localDateKey: () => '2026-12-28',
        setTimeout: fn => tasks.push(fn), clearTimeout() {},
        apiRequest: async (_, options) => {
            const body = JSON.parse(options.body);
            assert.equal(body.product, '轴');
            return {json: async () => ctx.sample};
        },
        sample: {recent: 100, last: '2026-12-27'}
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
    assert.equal(fields.forecastAmount.textContent, '¥1,160.00');
    ctx.sample.last = ctx.localDateKey();
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.forecastAmount.textContent, '¥1,110.00');
});

test('missing history and stale replies cannot overwrite a newer estimate', async () => {
    const {ctx, fields, tasks} = fixture();
    ctx.sample.recent = null;
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.match(fields.forecastBasis.textContent, /记录不足/);
    ctx.previewMonthlyGoal();
    fields.goalRest.value = '4';
    ctx.previewMonthlyGoal();
    await tasks.shift()();
    assert.equal(fields.forecastAmount.textContent, '¥1,010.00');
    fields.goalForm.dataset.month = '2026-11';
    ctx.previewMonthlyGoal();
    assert.equal(fields.incomeForecast.hidden, true);
});
