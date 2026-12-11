const rushForm = document.getElementById('rushForm');
const rushProduct = document.getElementById('rushProduct');
const rushVerdict = document.getElementById('rushVerdict');
const rushRates = document.getElementById('rushRates');
let rushVersion = 0;

function clearRushResult() {
    rushVersion++;
    rushVerdict.textContent = '';
    rushRates.textContent = '';
}

function renderRushProducts() {
    const previous = rushProduct.value || currentState.latest_product?.part_name;
    rushProduct.replaceChildren(...currentState.part_types.map(part => new Option(part.name, part.name)));
    if (previous && currentState.part_types.some(part => part.name === previous)) rushProduct.value = previous;
    if (!rushForm.elements.deadline.value) rushForm.elements.deadline.value = localDateKey();
    clearRushResult();
}

rushForm.addEventListener('input', clearRushResult);
rushForm.addEventListener('submit', async event => {
    event.preventDefault();
    clearRushResult();
    const version = rushVersion;
    rushVerdict.textContent = '正在估算…';
    try {
        const response = await apiRequest('/api/rush-estimate', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify(Object.fromEntries(new FormData(rushForm)))
        });
        const r = await response.json();
        if (version !== rushVersion) return;
        const rate = value => value === null ? '样本不足' : value.toLocaleString('zh-CN', {maximumFractionDigits: 2}) + ' 件/天';
        let verdict;
        if (r.overdue) verdict = '发货截止日已过';
        else if (!r.needed) verdict = '现有合格件足够发货';
        else if (!r.days) verdict = '可用生产时间已用完';
        else if (r.capacity === null) verdict = '记录不足，暂无法判断能否赶上';
        else verdict = r.capacity >= r.needed ? '按近期效率预计能赶上' : '按近期效率预计赶不上';
        rushVerdict.textContent = verdict + '。还需投产 ' + r.needed + ' 件。';
        const sample = r.samples ? r.first + ' 至 ' + r.last + '，共 ' + r.samples + ' 个交件日' : '暂无交件';
        rushRates.textContent = '历史 ' + rate(r.historical) + '（' + sample + '） · 近期 ' + rate(r.recent)
            + ' · 可用 ' + r.days + ' 天' + (r.required === null ? '' : ' · 所需效率 ' + rate(r.required))
            + (r.capacity === null ? '' : ' · 预计可再生产 ' + r.capacity + ' 件');
    } catch (error) {
        if (version === rushVersion) rushVerdict.textContent = error.message;
    }
});
