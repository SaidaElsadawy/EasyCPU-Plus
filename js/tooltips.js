"use strict";

// =====================================================================
// NEW FEATURE: Interactive Tooltips (التلميحات التفاعلية)
// ---------------------------------------------------------------------
// الشرح: كل عنصر في الصفحة له خاصية title يتحول تلقائياً إلى تلميح
// منسّق يظهر عند تمرير الماوس أو التركيز بلوحة المفاتيح أو لمس الشاشة.
// نقل النص من title إلى data-tip يمنع ظهور تلميح المتصفح الافتراضي
// مع تلميحنا (ظهورهما معاً مزعج). نستخدم "تفويض الأحداث" (Event
// Delegation): مستمع واحد على document يخدم كل العناصر، حتى العناصر
// التي تُنشأ لاحقاً بالجافاسكربت.
// =====================================================================

const Tooltips = (() => {
    let tipBox = null;       // عنصر <div> الذي يعرض النص
    let hideTimer = null;    // مؤقت إخفاء التلميح على شاشات اللمس

    // تحويل كل title إلى data-tip
    function convertTitles(root) {
        (root || document).querySelectorAll('[title]').forEach(el => {
            const text = el.getAttribute('title');
            if (text) {
                el.setAttribute('data-tip', text);
                // aria-label للقارئات الصوتية إن لم يكن موجوداً
                if (!el.getAttribute('aria-label') && !el.textContent.trim()) el.setAttribute('aria-label', text);
            }
            el.removeAttribute('title');
        });
    }

    // عرض التلميح قرب العنصر
    function show(target) {
        const text = target.getAttribute('data-tip');
        if (!text) return;
        tipBox.textContent = text;
        tipBox.style.display = 'block';

        // نحسب الموضع: أسفل العنصر، وإن لم تتسع الشاشة نضعه أعلاه
        const rect = target.getBoundingClientRect();
        const tipRect = tipBox.getBoundingClientRect();
        let left = rect.left + rect.width / 2 - tipRect.width / 2;
        left = Math.max(6, Math.min(left, window.innerWidth - tipRect.width - 6));
        let top = rect.bottom + 8;
        if (top + tipRect.height > window.innerHeight - 6) top = rect.top - tipRect.height - 8;
        tipBox.style.left = left + 'px';
        tipBox.style.top = Math.max(6, top) + 'px';
    }

    function hide() {
        if (tipBox) tipBox.style.display = 'none';
    }

    function init() {
        tipBox = document.createElement('div');
        tipBox.id = 'tooltip-box';
        tipBox.setAttribute('role', 'tooltip');
        document.body.appendChild(tipBox);

        convertTitles(document);

        document.addEventListener('mouseover', (e) => {
            const t = e.target.closest('[data-tip]');
            if (t) show(t); else hide();
        });
        document.addEventListener('mouseout', (e) => {
            if (!e.relatedTarget || !e.relatedTarget.closest || !e.relatedTarget.closest('[data-tip]')) hide();
        });
        // لوحة المفاتيح: التلميح يظهر عند التركيز (Tab)
        document.addEventListener('focusin', (e) => {
            const t = e.target.closest('[data-tip]');
            if (t) show(t);
        });
        document.addEventListener('focusout', hide);
        // شاشات اللمس: لا يوجد hover، فنُظهر التلميح عند اللمس لمدة قصيرة
        document.addEventListener('touchstart', (e) => {
            const t = e.target.closest('[data-tip]');
            if (!t) { hide(); return; }
            show(t);
            clearTimeout(hideTimer);
            hideTimer = setTimeout(hide, 2500);
        }, { passive: true });
        document.addEventListener('scroll', hide, true);
    }

    document.addEventListener('DOMContentLoaded', init);

    return { convertTitles };
})();
