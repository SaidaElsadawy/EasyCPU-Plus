"use strict";

// ملف تبديل الوضع بين Beginner (مبسّط) و Advanced (كل الأدوات).
// الاختيار يُحفظ في localStorage، وكلاس advanced-mode على <body> يُظهر عناصر .adv.

const Mode = (() => {
    const STORAGE_KEY = 'easycpu_mode';
    let advanced = false;

    // قراءة الوضع المحفوظ وربط مفتاح التبديل Beginner/Advanced
    function init() {
        advanced = localStorage.getItem(STORAGE_KEY) === 'advanced';
        applyMode();
        const sw = document.getElementById('mode-switch');
        if (sw) {
            sw.checked = advanced;
            sw.addEventListener('change', () => {
                advanced = sw.checked;
                localStorage.setItem(STORAGE_KEY, advanced ? 'advanced' : 'beginner');
                applyMode();
            });
        }
    }

    // تطبيق الوضع على الصفحة بإضافة/إزالة كلاس advanced-mode
    function applyMode() {
        document.body.classList.toggle('advanced-mode', advanced);
        if (typeof Highlight !== 'undefined') Highlight.render();
    }

    // هل الوضع الحالي Advanced؟
    function isAdvanced() {
        return advanced;
    }

    document.addEventListener('DOMContentLoaded', init);

    return { isAdvanced, init };
})();
