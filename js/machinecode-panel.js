"use strict";

// =====================================================================
// NEW FEATURE: Machine Code Panel (لوحة عرض الكود الآلي)
// ---------------------------------------------------------------------
// الشرح: تعرض جدولاً بجانب كل تعليمة Assembly: العنوان (Offset) ثم
// البايتات بنظام Hex ثم نص التعليمة. النتائج تأتي من MachineCode.generate
// (ملف machinecode.js) بعد الضغط على Assemble. والصف الذي يوافق
// التعليمة القادمة للتنفيذ يتم تظليله أثناء Step / Run.
// =====================================================================

const MachineCodePanel = (() => {

    // سطر الكود المصدري الحالي المظلل (لتظليل الصف المقابل)
    let rowsByLine = {};

    // عنوان 16 بت بصيغة Hex
    const hex4 = v => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

    // رسم الجدول بعد نجاح Assemble
    // program: ناتج Assembler.assemble ، source: نص المحرر
    function render(program, source) {
        const tbody = document.getElementById('machine-tbody');
        const summary = document.getElementById('machine-summary');
        if (!tbody) return;
        tbody.innerHTML = '';
        rowsByLine = {};

        const results = MachineCode.generate(program);
        const lines = source.split('\n');
        let totalBytes = 0, unsupportedCount = 0;

        results.forEach(r => {
            const tr = document.createElement('tr');
            // نص التعليمة: السطر الأصلي بدون التعليق
            const text = (lines[r.line - 1] || '').split(';')[0].trim();

            const tdAddr = document.createElement('td');
            tdAddr.textContent = hex4(r.address);
            const tdHex = document.createElement('td');
            tdHex.className = 'mc-hex';
            const tdText = document.createElement('td');
            tdText.textContent = text;

            if (r.error) {
                // لا نخترع Hex: نكتب "غير مدعوم" والسبب يظهر عند تمرير الماوس
                tdHex.textContent = 'unsupported';
                tdHex.classList.add('mc-error');
                tr.dataset.tip = r.error;
                unsupportedCount++;
            } else {
                tdHex.textContent = r.hex;
                totalBytes += r.bytes.length;
            }
            tr.appendChild(tdAddr);
            tr.appendChild(tdHex);
            tr.appendChild(tdText);
            tbody.appendChild(tr);
            rowsByLine[r.line] = tr;
        });

        if (summary) {
            summary.textContent = results.length + ' instructions, ' + totalBytes + ' bytes' +
                (unsupportedCount ? ', ' + unsupportedCount + ' unsupported' : '');
        }
    }

    // مسح الجدول (عند Reset أو فشل الـ Assemble)
    function clear() {
        const tbody = document.getElementById('machine-tbody');
        if (tbody) tbody.innerHTML = '';
        const summary = document.getElementById('machine-summary');
        if (summary) summary.textContent = 'Press Assemble to generate machine code.';
        rowsByLine = {};
    }

    // تظليل صف التعليمة القادمة (lineNum = رقم السطر، أو -1 لإزالة التظليل)
    function highlightLine(lineNum) {
        Object.values(rowsByLine).forEach(tr => tr.classList.remove('current'));
        const tr = rowsByLine[lineNum];
        if (tr) {
            tr.classList.add('current');
            tr.scrollIntoView({ block: 'nearest' });
        }
    }

    document.addEventListener('DOMContentLoaded', clear);

    return { render, clear, highlightLine };
})();
