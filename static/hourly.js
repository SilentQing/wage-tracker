let editingHourlyId = null;

function hourlySubmissionPayload() {
    return {work_date: document.getElementById('hourlyDate').value,
        hours: document.getElementById('hourlyHours').value,
        hourly_rate: document.getElementById('hourlyRate').value,
        note: document.getElementById('hourlyNote').value.trim()};
}

function cancelHourlyEdit() {
    editingHourlyId = null;
    document.getElementById('hourlyHours').value = '';
    document.getElementById('hourlyNote').value = '';
    document.getElementById('hourlySubmit').textContent = '添加大工记录';
    document.getElementById('hourlyCancelEdit').hidden = true;
}

async function submitHourly(event) {
    event.preventDefault();
    const payload = hourlySubmissionPayload();
    if (editingHourlyId === null) await submitDurable('hourly', payload);
    else await mutate(`/api/hourly/${encodeURIComponent(editingHourlyId)}`, 'PUT', payload,
        cancelHourlyEdit, payload.work_date.slice(0, 7));
}

function renderHourly() {
    const totals = currentState.totals;
    document.getElementById('hourlySummary').textContent = `当前周期大工 ${totals.hourly_work_hours} 小时，工资 ¥${totals.hourly_pay.toFixed(2)}；时长不再次加入考勤总工时。`;
    document.getElementById('hourlyWarning').textContent = totals.hourly_work_hours > totals.total_hours
        ? '大工小时数超过当前考勤总工时，请核对出勤和加班设置。' : '';
    const input = document.getElementById('hourlyDate');
    if (!input.value) input.value = localDateKey();
    input.max = localDateKey();
    document.querySelectorAll('#hourlyForm input, #hourlyForm button').forEach(element => { element.disabled = overtimeSaving; });
    for (const [container, records, deleted] of [
        ['hourlyRecords', currentState.hourly_records, false],
        ['deletedHourlyRecords', currentState.deleted_hourly_records, true]]) {
        const list = document.getElementById(container);
        list.replaceChildren();
        for (const record of records) {
            const row = document.createElement('div');
            row.className = 'border-b py-2 text-sm break-words';
            const label = document.createElement('p');
            label.textContent = `${record.work_date} · ${record.hours} 小时 × ¥${record.hourly_rate}/小时 = ¥${record.amount.toFixed(2)}${record.note ? ` · ${record.note}` : ''}`;
            row.append(label);
            const locked = currentState.locked_months.includes(record.work_date.slice(0, 7));
            for (const action of deleted ? ['恢复'] : ['编辑', '删除']) {
                const button = document.createElement('button');
                button.textContent = action;
                button.disabled = overtimeSaving || locked;
                button.className = 'border rounded-lg px-3 py-2';
                button.onclick = async () => {
                    if (action === '编辑') {
                        editingHourlyId = record.id;
                        for (const [id, value] of [['hourlyDate', record.work_date], ['hourlyHours', record.hours], ['hourlyRate', record.hourly_rate], ['hourlyNote', record.note]]) document.getElementById(id).value = value;
                        document.getElementById('hourlySubmit').textContent = '保存大工修改';
                        document.getElementById('hourlyCancelEdit').hidden = false;
                        document.getElementById('hourlyForm').scrollIntoView({block: 'center'});
                    } else if (confirm(`${action}这条大工记录？`)) {
                        await mutate(`/api/hourly/${encodeURIComponent(record.id)}${deleted ? '/restore' : ''}`, deleted ? 'POST' : 'DELETE', undefined,
                            () => { if (editingHourlyId === record.id) cancelHourlyEdit(); });
                    }
                };
                row.append(button);
            }
            list.append(row);
        }
        if (!records.length) list.textContent = deleted ? '没有已删除大工记录' : '当前周期尚无大工记录';
    }
}
