const goalForm = document.getElementById('goalForm');
const goalTarget = document.getElementById('goalTarget');
const goalRest = document.getElementById('goalRest');
const goalProduct = document.getElementById('goalProduct');

const goalStock = document.getElementById('goalStock');
let goalForecastVersion = 0;
let goalForecastTimer;
let goalForecastRequest;

function previewGoalForecast() {
    const version = ++goalForecastVersion;
    clearTimeout(goalForecastTimer);
    goalForecastRequest?.abort();
    const output = document.getElementById('goalForecastAmount');
    const details = document.getElementById('goalForecastDetails');
    const basis = document.getElementById('goalForecastBasis');
    output.textContent = '—';
    details.textContent = '';
    basis.textContent = '';
    const month = goalForm.dataset.month;
    if (!month || month === 'ALL') return;
    const today = localDateKey();
    const earned = currentState.totals.total_pay;
    if (month < today.slice(0, 7) || currentState.locked) {
        output.textContent = `¥${earned.toFixed(2)}`;
        details.textContent = '该月已结束或已锁定，显示已计应发收入，不再预测。';
        return;
    }
    if (month > today.slice(0, 7)) {
        details.textContent = '切换到当前月份，可按最近效率估算本月收入。';
        return;
    }
    if (!goalRest.validity.valid || !goalStock.validity.valid) {
        details.textContent = '请检查剩余计划休息天数和已做未交数量。';
        return;
    }
    const latest = currentState.latest_product;
    const product = goalProduct.value || latest?.part_name;
    const part = currentState.part_types.find(item => item.name === product);
    const price = goalProduct.value ? part?.unit_price : latest?.unit_price ?? part?.unit_price;
    if (!product || !(price > 0)) {
        details.textContent = '请选择有正单价的产品，或先设置产品默认单价。';
        return;
    }
    const [year, m] = month.split('-').map(Number);
    const lastDay = new Date(year, m, 0).getDate();
    const days = Math.max(0, lastDay - Number(today.slice(8)) - goalRest.valueAsNumber);
    const stock = Number(goalStock.value);
    const stockPay = Math.round(stock * price * 100) / 100;
    const target = goalTarget.validity.valid ? goalTarget.valueAsNumber : null;
    basis.textContent = '沿用赶货计算：最近最多9个交件日的历史效率，结合上次交件后的天数和库存估算。预测从明天至月底，扣除计划休息；库存留空按0。仅追加该产品合格计件收入，未发生的大工、补贴及奖金不推算。'
        + (currentState.reconciliation.pending_prices ? ' 当前存在待定价交件，金额可能偏低。' : '');
    const show = (rate, sample) => {
        const pieces = days ? Math.floor(rate * days + 1e-9) : 0;
        const extra = Math.round(pieces * price * 100) / 100;
        const total = Math.round((earned + stockPay + extra) * 100) / 100;
        output.textContent = `¥${total.toFixed(2)}`;
        details.textContent = `已计应发 ¥${earned.toFixed(2)} + 库存 ${stock} 件 ¥${stockPay.toFixed(2)} + 预计再做 ${pieces} 件 ¥${extra.toFixed(2)}。`
            + `按${product} ¥${price}/件，剩余 ${days} 个预测生产日。`
            + (rate === null ? '' : `近期约 ${rate.toFixed(2)} 件/天（${sample}）。`)
            + (target === null ? '' : total >= target ? `预计达到目标，超出 ¥${(total - target).toFixed(2)}。` : `预计距目标还差 ¥${(target - total).toFixed(2)}。`);
    };
    if (!days) {
        show(null, '');
        return;
    }
    output.textContent = '正在估算…';
    goalForecastTimer = setTimeout(async () => {
        const controller = new AbortController();
        goalForecastRequest = controller;
        try {
            const response = await fetch('/api/rush-estimate', {
                method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
                body: JSON.stringify({product, deadline: `${month}-${lastDay}`, gap: 0, stock,
                    scrap_percent: 0, today_remaining: 0})
            });
            if (!response.ok) throw new Error('estimate failed');
            const result = await response.json();
            if (version !== goalForecastVersion) return;
            if (!Number.isFinite(result.recent)) {
                output.textContent = '样本不足';
                details.textContent = '暂无足够记录估算近期效率。补充该产品交件记录或已做未交数量后自动更新。';
                return;
            }
            show(result.recent, `${result.first} 至 ${result.last}，${result.samples} 个交件日`);
        } catch (error) {
            if (version !== goalForecastVersion || error.name === 'AbortError') return;
            output.textContent = '暂无法估算';
            details.textContent = '读取近期效率失败，请检查连接后调整输入或刷新重试。';
        }
    }, 250);
}

function renderMonthlyGoal() {
    const month = document.getElementById('monthSelect').value;
    document.getElementById('goalPanel').hidden = month === 'ALL';
    goalForm.dataset.month = month;
    if (month === 'ALL') { previewGoalForecast(); return; }
    const saved = currentState.monthly_goal;
    goalTarget.value = saved?.target ?? 8000;
    goalRest.value = saved?.rest_days ?? 0;
    goalStock.value = '';
    const recent = currentState.latest_product;
    const autoLabel = recent ? `跟随最近交件 · ${recent.part_name}` : '跟随最近交件（暂无记录）';
    goalProduct.replaceChildren(new Option(autoLabel, ''));
    for (const part of currentState.part_types) goalProduct.add(new Option(part.name, part.name));
    goalProduct.value = saved?.part_name ?? '';
    previewMonthlyGoal();
}

function previewMonthlyGoal() {
    previewGoalForecast();
    const output = document.getElementById('goalResult');
    const progress = document.getElementById('goalProgress');
    progress.textContent = '';
    if (!goalTarget.validity.valid || !goalRest.validity.valid || !goalStock.validity.valid) {
        output.textContent = '请检查目标金额、休息天数和已做数量。';
        return;
    }
    const month = goalForm.dataset.month;
    const today = localDateKey();
    const [year, m] = month.split('-').map(Number);
    const monthDays = new Date(year, m, 0).getDate();
    const currentMonth = today.slice(0, 7);
    const remaining = month < currentMonth ? 0 : monthDays - (month === currentMonth ? Number(today.slice(8)) - 1 : 0);
    const days = Math.max(0, remaining - goalRest.valueAsNumber);
    const earned = currentState.totals.total_pay;
    const gapCents = Math.max(0, Math.round(goalTarget.valueAsNumber * 100) - Math.round(earned * 100));
    progress.textContent = `已计应发 ¥${earned.toFixed(2)} · 距目标 ¥${(gapCents / 100).toFixed(2)} · 剩余 ${days} 个生产日（含今天，如在本月）`;
    if (!gapCents) { output.textContent = '已达到本月收入目标。'; return; }
    if (!remaining) { output.textContent = '本月已结束。'; return; }
    const recent = currentState.latest_product;
    const name = goalProduct.value || recent?.part_name;
    const part = currentState.part_types.find(item => item.name === name);
    const price = goalProduct.value ? part?.unit_price : recent?.unit_price ?? part?.unit_price;
    if (!name || !(price > 0)) {
        output.textContent = '请选择有正单价的产品，或先设置产品默认单价。';
        return;
    }
    // Prices can have fractional cents. Remove floating point noise at integer boundaries.
    const exact = gapCents / (100 * price);
    const pieces = Math.ceil(exact - Number.EPSILON * exact);
    const toMake = Math.max(0, pieces - Number(goalStock.value));
    output.textContent = `按${name} ¥${price}/件估算，还需交 ${pieces} 件合格品。`;
    if (!toMake) { output.textContent += '已做未交的数量足够。'; return; }
    output.textContent += `还需生产 ${toMake} 件。`;
    if (!days) { output.textContent += '剩余日期均已安排休息。'; return; }
    const base = Math.floor(toMake / days);
    const extra = toMake % days;
    const schedule = extra ? `${extra} 天各做 ${base + 1} 件，其余 ${days - extra} 天各做 ${base} 件` : `每天做 ${base} 件`;
    output.textContent += schedule + '。';
}

goalProduct.addEventListener('input', () => { goalStock.value = ''; });
goalForm.addEventListener('input', previewMonthlyGoal);
goalForm.addEventListener('submit', async event => {
    event.preventDefault();
    const month = goalForm.dataset.month;
    if (month !== document.getElementById('monthSelect').value) return;
    const stock = goalStock.value;
    const product = goalProduct.value;
    const ok = await mutate('/api/monthly-goal', 'PUT', {month, target: goalTarget.value,
        part_name: goalProduct.value || null, rest_days: goalRest.valueAsNumber}, () => {}, month);
    if (ok && goalForm.dataset.month === month && product === goalProduct.value) {
        goalStock.value = stock;
        previewMonthlyGoal();
    }
});
