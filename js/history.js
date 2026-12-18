"use strict";

// =====================================================================
// NEW FEATURE: Execution History (سجل التنفيذ)
// ---------------------------------------------------------------------
// الشرح: يسجّل كل تعليمة تم تنفيذها بالترتيب الزمني، ويعرض رقم الخطوة
// ورقم السطر في الكود ونص التعليمة. عند الضغط على أي خطوة قديمة
// يتم تظليل سطرها في المحرر وعرض قيم المسجلات والـ Flags كما كانت
// بعد تنفيذ تلك الخطوة (للمراجعة فقط، لا يغيّر حالة المعالج).
// يختلف عن Trace Log الأصلي في أنه يعمل في الوضعين Beginner و Advanced
// ويعرض نص التعليمة من الكود المصدري ويتزامن مع زر Step Back.
// =====================================================================

const ExecutionHistory = (() => {

    // مصفوفة السجل: كل عنصر = { step, line, text, regs, flags }
    const entries = [];
    // أقصى عدد خطوات نحتفظ بها حتى لا تثقل الذاكرة (نفس حد Step Back الأصلي)
    const MAX_ENTRIES = 1000;

    // تحويل رقم إلى Hex بطول 4 (للمسجلات 16 بت)
    const hex4 = v => (v & 0xFFFF).toString(16).toUpperCase().padStart(4, '0');

    // نص التعليمة من سطر الكود المصدري (نحذف التعليق بعد ; والمسافات الزائدة)
    function instructionText(sourceCode, lineNum) {
        const raw = sourceCode.split('\n')[lineNum - 1] || '';
        return raw.split(';')[0].trim();
    }

    // نص مختصر للـ Flags مثل "CZ" (نفس فكرة الـ Trace الأصلي)
    function flagsText(f) {
        let s = '';
        if (f.cf) s += 'C';
        if (f.zf) s += 'Z';
        if (f.sf) s += 'S';
        if (f.of) s += 'O';
        if (f.pf) s += 'P';
        if (f.af) s += 'A';
        return s || '-';
    }

    // تُستدعى بعد كل تنفيذ تعليمة (Step / Run / Run to BP)
    // result: ناتج CPU.step() ، sourceCode: نص المحرر الحالي
    function record(result, sourceCode) {
        if (!result || !result.line) return;       // لا سطر = لا شيء نسجله
        const state = CPU.getState();
        const entry = {
            step: state.stepCount,
            line: result.line,
            text: instructionText(sourceCode, result.line),
            regs: state.regs,                      // نسخة من المسجلات بعد التنفيذ
            flags: flagsText(state.flags)
        };
        entries.push(entry);
        appendRow(entry);
        if (entries.length > MAX_ENTRIES) {        // حذف الأقدم عند تجاوز الحد
            entries.shift();
            const tbody = document.getElementById('history-tbody');
            if (tbody && tbody.firstChild) tbody.removeChild(tbody.firstChild);
        }
    }

    // عند Step Back نحذف آخر خطوة من السجل لأنها أُلغيت
    function removeLast() {
        if (entries.length === 0) return;
        entries.pop();
        const tbody = document.getElementById('history-tbody');
        if (tbody && tbody.lastChild) tbody.removeChild(tbody.lastChild);
        showDetail(null);
    }

    // مسح السجل بالكامل (عند Assemble أو Reset أو زر Clear)
    function clear() {
        entries.length = 0;
        const tbody = document.getElementById('history-tbody');
        if (tbody) tbody.innerHTML = '';
        showDetail(null);
    }

    // إضافة صف جديد في جدول السجل
    function appendRow(entry) {
        const tbody = document.getElementById('history-tbody');
        if (!tbody) return;
        const tr = document.createElement('tr');
        tr.dataset.step = entry.step;
        // textContent بدل innerHTML لأن نص التعليمة يأتي من المستخدم (حماية من HTML)
        const cells = [entry.step, entry.line, entry.text];
        cells.forEach(value => {
            const td = document.createElement('td');
            td.textContent = value;
            tr.appendChild(td);
        });
        tbody.appendChild(tr);
        const body = document.getElementById('history-body');
        if (body) body.scrollTop = body.scrollHeight;   // نبقى عند آخر خطوة
    }

    // عرض تفاصيل خطوة قديمة (المسجلات + Flags) أسفل الجدول
    function showDetail(entry) {
        const box = document.getElementById('history-detail');
        if (!box) return;
        if (!entry) { box.textContent = 'Click a step to review the registers after it.'; return; }
        const r = entry.regs;
        box.textContent = 'Step ' + entry.step + ' (line ' + entry.line + '):  ' +
            'AX=' + hex4(r.ax) + '  BX=' + hex4(r.bx) + '  CX=' + hex4(r.cx) +
            '  DX=' + hex4(r.dx) + '  SP=' + hex4(r.sp) + '  Flags=' + entry.flags;
    }

    // ربط الأحداث: الضغط على صف = مراجعة الخطوة، وزر Clear
    function init() {
        const tbody = document.getElementById('history-tbody');
        if (tbody) {
            tbody.addEventListener('click', (e) => {
                const tr = e.target.closest('tr');
                if (!tr) return;
                const entry = entries.find(x => String(x.step) === tr.dataset.step);
                if (!entry) return;
                // تمييز الصف المختار
                tbody.querySelectorAll('tr.selected').forEach(r => r.classList.remove('selected'));
                tr.classList.add('selected');
                showDetail(entry);
                // تظليل سطر الخطوة في المحرر (نفس كلاس الـ Trace الأصلي)
                document.querySelectorAll('#line-numbers div').forEach((div, idx) => {
                    div.classList.toggle('current-line', idx + 1 === entry.line);
                });
            });
        }
        const clearBtn = document.getElementById('btn-clear-history');
        if (clearBtn) clearBtn.addEventListener('click', clear);
        showDetail(null);
    }

    document.addEventListener('DOMContentLoaded', init);

    return { record, removeLast, clear };
})();
