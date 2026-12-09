const goalForm = document.getElementById('goalForm');
const goalTarget = document.getElementById('goalTarget');
const goalRest = document.getElementById('goalRest');
const goalProduct = document.getElementById('goalProduct');

const goalStock = document.getElementById('goalStock');

function renderMonthlyGoal() {
    const month = document.getElementById('monthSelect').value;
    document.getElementById('goalPanel').hidden = month === 'ALL';
    goalForm.dataset.month = month;
    if (month === 'ALL') return;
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
