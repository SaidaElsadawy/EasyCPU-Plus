"use strict";

// =====================================================================
// NEW FEATURE: Instruction Guide (دليل التعليمات)
// ---------------------------------------------------------------------
// الشرح: نافذة منبثقة تشرح كل تعليمة مدعومة في المحاكي: الصيغة (Syntax)
// والغرض منها ومثال بسيط. البيانات كلها في المصفوفة GUIDE_DATA بالأسفل،
// فإذا أردت إضافة تعليمة جديدة تكتب عنصراً جديداً فقط دون تعديل باقي الكود.
// الشرح مكتوب بلغة مبسطة للمبتدئين (إنجليزي + سطر عربي).
// =====================================================================

const InstructionGuide = (() => {

    // قاعدة بيانات الدليل: كل عنصر = تعليمة واحدة
    // name: الاسم | syntax: الصيغة | purpose: الغرض (EN) | ar: الغرض (AR)
    // example: مثال بسيط | note: ملاحظة اختيارية
    const GUIDE_DATA = [
        // ---------- نقل البيانات ----------
        { cat: 'Data Transfer', name: 'MOV', syntax: 'MOV destination, source',
          purpose: 'Copies the source value into the destination. The source is not changed.',
          ar: 'ينسخ قيمة المصدر إلى الوجهة.',
          example: 'mov ax, 5      ; AX = 5\nmov bx, ax     ; BX = AX',
          note: 'You cannot move memory to memory directly, and flags are not affected.' },
        { cat: 'Data Transfer', name: 'PUSH', syntax: 'PUSH source',
          purpose: 'Puts a 16-bit value on top of the stack and decreases SP by 2.',
          ar: 'يضع قيمة 16 بت في المكدس (Stack) وينقص SP بمقدار 2.',
          example: 'push ax        ; save AX on the stack' },
        { cat: 'Data Transfer', name: 'POP', syntax: 'POP destination',
          purpose: 'Takes the top 16-bit value from the stack into the destination and increases SP by 2.',
          ar: 'يسحب القيمة العليا من المكدس إلى الوجهة.',
          example: 'pop bx         ; BX = value taken from stack',
          note: 'Always POP in the reverse order of PUSH.' },
        { cat: 'Data Transfer', name: 'XCHG', syntax: 'XCHG operand1, operand2',
          purpose: 'Swaps the two operands.', ar: 'يبدّل قيمتي المعاملين.',
          example: 'xchg ax, bx    ; swap AX and BX' },
        { cat: 'Data Transfer', name: 'LEA', syntax: 'LEA register16, memory',
          purpose: 'Loads the ADDRESS of a memory operand (not its content) into a register.',
          ar: 'يحمّل عنوان المتغير (وليس قيمته) في مسجل.',
          example: 'lea si, msg    ; SI = address of msg' },

        // ---------- العمليات الحسابية ----------
        { cat: 'Arithmetic', name: 'ADD', syntax: 'ADD destination, source',
          purpose: 'destination = destination + source.', ar: 'الجمع: الوجهة = الوجهة + المصدر.',
          example: 'mov al, 5\nadd al, 3     ; AL = 8',
          note: 'Updates CF, ZF, SF, OF, PF, AF.' },
        { cat: 'Arithmetic', name: 'SUB', syntax: 'SUB destination, source',
          purpose: 'destination = destination - source.', ar: 'الطرح: الوجهة = الوجهة - المصدر.',
          example: 'mov al, 9\nsub al, 4     ; AL = 5',
          note: 'If the result is negative, CF (borrow) becomes 1.' },
        { cat: 'Arithmetic', name: 'MUL', syntax: 'MUL source',
          purpose: 'Unsigned multiply. 8-bit source: AX = AL × source. 16-bit source: DX:AX = AX × source.',
          ar: 'ضرب بدون إشارة. النتيجة تُوضع في AX (أو DX:AX).',
          example: 'mov al, 6\nmov bl, 7\nmul bl        ; AX = 42' },
        { cat: 'Arithmetic', name: 'DIV', syntax: 'DIV source',
          purpose: 'Unsigned divide. 8-bit: AL = AX / source, AH = remainder. 16-bit: AX = DX:AX / source, DX = remainder.',
          ar: 'قسمة بدون إشارة: الناتج في AL والباقي في AH (للـ 8 بت).',
          example: 'mov ax, 17\nmov bl, 5\ndiv bl        ; AL = 3, AH = 2',
          note: 'Dividing by zero (or a too-large result) stops the program with an error.' },
        { cat: 'Arithmetic', name: 'INC', syntax: 'INC operand',
          purpose: 'Adds 1 to the operand.', ar: 'يزيد القيمة بمقدار 1.',
          example: 'inc cx         ; CX = CX + 1', note: 'Does not change CF.' },
        { cat: 'Arithmetic', name: 'DEC', syntax: 'DEC operand',
          purpose: 'Subtracts 1 from the operand.', ar: 'ينقص القيمة بمقدار 1.',
          example: 'dec cx         ; CX = CX - 1', note: 'Does not change CF.' },
        { cat: 'Arithmetic', name: 'NEG', syntax: 'NEG operand',
          purpose: 'Changes the sign (two\'s complement): operand = 0 - operand.', ar: 'يعكس الإشارة (المتمم الثنائي).',
          example: 'mov al, 5\nneg al         ; AL = FBh (-5)' },

        // ---------- العمليات المنطقية ----------
        { cat: 'Logic', name: 'AND', syntax: 'AND destination, source',
          purpose: 'Bitwise AND: a result bit is 1 only if both bits are 1. Used to clear bits.',
          ar: 'AND على مستوى البت. تُستخدم لتصفير بتات معينة.',
          example: 'mov al, 0FFh\nand al, 0Fh    ; AL = 0Fh' },
        { cat: 'Logic', name: 'OR', syntax: 'OR destination, source',
          purpose: 'Bitwise OR: a result bit is 1 if at least one bit is 1. Used to set bits.',
          ar: 'OR على مستوى البت. تُستخدم لجعل بتات معينة 1.',
          example: 'mov al, 1\nor al, 80h     ; AL = 81h' },
        { cat: 'Logic', name: 'XOR', syntax: 'XOR destination, source',
          purpose: 'Bitwise XOR: a result bit is 1 if the bits are different.',
          ar: 'XOR على مستوى البت. XOR AX,AX يصفّر AX.',
          example: 'xor ax, ax     ; AX = 0 (common trick)' },
        { cat: 'Logic', name: 'NOT', syntax: 'NOT operand',
          purpose: 'Flips every bit of the operand (0 becomes 1, 1 becomes 0).', ar: 'يقلب كل البتات.',
          example: 'mov al, 0F0h\nnot al         ; AL = 0Fh', note: 'Flags are not affected.' },
        { cat: 'Logic', name: 'TEST', syntax: 'TEST operand1, operand2',
          purpose: 'Like AND but only sets the flags; the result is thrown away.', ar: 'مثل AND لكن يغيّر الـ Flags فقط.',
          example: 'test al, 1     ; ZF = 1 if AL is even' },
        { cat: 'Logic', name: 'SHL / SHR', syntax: 'SHL operand, 1   or   SHL operand, CL',
          purpose: 'Shift bits left (×2) or right (÷2). The bit that falls out goes to CF.',
          ar: 'إزاحة البتات يساراً (ضرب ×2) أو يميناً (قسمة ÷2).',
          example: 'mov al, 3\nshl al, 1     ; AL = 6',
          note: 'On the real 8086 the count must be 1 or CL.' },

        // ---------- المقارنة والقفز ----------
        { cat: 'Compare & Jump', name: 'CMP', syntax: 'CMP operand1, operand2',
          purpose: 'Compares two values by subtracting them, but only the flags change.',
          ar: 'يقارن قيمتين بالطرح دون حفظ الناتج، ويحدّث الـ Flags فقط.',
          example: 'cmp al, 10     ; then use JE / JG / JL ...' },
        { cat: 'Compare & Jump', name: 'JMP', syntax: 'JMP label',
          purpose: 'Always jumps to the label (unconditional jump).', ar: 'قفز غير مشروط إلى Label.',
          example: 'jmp done\n...\ndone:' },
        { cat: 'Compare & Jump', name: 'JE / JZ', syntax: 'JE label',
          purpose: 'Jump if Equal (ZF = 1), usually right after CMP.', ar: 'يقفز إذا كانت القيمتان متساويتين.',
          example: 'cmp al, 5\nje equal' },
        { cat: 'Compare & Jump', name: 'JNE / JNZ', syntax: 'JNE label',
          purpose: 'Jump if Not Equal (ZF = 0).', ar: 'يقفز إذا لم تتساويا.',
          example: 'cmp al, 5\njne different' },
        { cat: 'Compare & Jump', name: 'JG / JL', syntax: 'JG label   /   JL label',
          purpose: 'Jump if Greater / Less, comparing SIGNED numbers (SF, OF, ZF).',
          ar: 'يقفز إذا كان الأول أكبر / أصغر (أرقام بإشارة).',
          example: 'cmp al, 5\njg bigger\njl smaller',
          note: 'For unsigned numbers use JA / JB instead.' },
        { cat: 'Compare & Jump', name: 'LOOP', syntax: 'LOOP label',
          purpose: 'Decreases CX by 1, then jumps to the label if CX is not zero. Repeats a block CX times.',
          ar: 'ينقص CX ويقفز إذا لم يصل إلى صفر (تكرار CX مرة).',
          example: 'mov cx, 5\nagain:\n  inc ax\n  loop again   ; repeats 5 times' },

        // ---------- الإجراءات ----------
        { cat: 'Procedures', name: 'CALL', syntax: 'CALL label',
          purpose: 'Calls a procedure: pushes the return address on the stack, then jumps to the label.',
          ar: 'استدعاء إجراء: يحفظ عنوان العودة في المكدس ثم يقفز.',
          example: 'call show\n...\nshow:\n  ...\n  ret' },
        { cat: 'Procedures', name: 'RET', syntax: 'RET',
          purpose: 'Returns from a procedure: pops the return address from the stack and jumps to it.',
          ar: 'العودة من الإجراء إلى مكان الاستدعاء.',
          example: 'ret', note: 'The stack top must hold the return address when RET runs.' },

        // ---------- الإدخال والإخراج ----------
        { cat: 'Input / Output', name: 'IN', syntax: 'IN AL, port   or   IN AL, DX',
          purpose: 'Reads a byte from an I/O port into AL.', ar: 'يقرأ بايت من بورت إدخال/إخراج إلى AL.',
          example: 'in al, 1       ; read input port 1' },
        { cat: 'Input / Output', name: 'OUT', syntax: 'OUT port, AL   or   OUT DX, AL',
          purpose: 'Sends the byte in AL to an I/O port (port 2 = LEDs, 3 = 7-segment, 8 = terminal).',
          ar: 'يرسل AL إلى بورت (2 = LED ، 3 = 7-Segment ، 8 = الطرفية).',
          example: 'mov al, 0FFh\nout 2, al      ; all LEDs on' },
        { cat: 'Input / Output', name: 'INT', syntax: 'INT number',
          purpose: 'Software interrupt. INT 21h calls DOS: AH=09h prints a $-string, AH=02h prints DL, AH=4Ch ends the program.',
          ar: 'مقاطعة برمجية. INT 21h لخدمات DOS مثل الطباعة والخروج.',
          example: 'mov ah, 4ch\nint 21h        ; exit program' },

        // ---------- أخرى ----------
        { cat: 'Other', name: 'NOP', syntax: 'NOP', purpose: 'Does nothing for one step.', ar: 'لا يفعل شيئاً.', example: 'nop' },
        { cat: 'Other', name: 'HLT', syntax: 'HLT', purpose: 'Stops the CPU.', ar: 'يوقف المعالج.', example: 'hlt' }
    ];

    // تحويل نص إلى HTML آمن (نمنع تفسير < و > كوسوم)
    function esc(s) {
        return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // عرض تفاصيل تعليمة واحدة في الجانب الأيمن
    function showEntry(index) {
        const e = GUIDE_DATA[index];
        const body = document.getElementById('guide-body');
        if (!body) return;
        body.innerHTML =
            '<h3>' + esc(e.name) + '</h3>' +
            '<p class="guide-cat">' + esc(e.cat) + '</p>' +
            '<h4>Syntax</h4><pre>' + esc(e.syntax) + '</pre>' +
            '<h4>What it does</h4><p>' + esc(e.purpose) + '</p>' +
            '<p class="guide-ar" dir="rtl">' + esc(e.ar) + '</p>' +
            '<h4>Example</h4><pre>' + esc(e.example) + '</pre>' +
            (e.note ? '<p class="guide-note"><strong>Note:</strong> ' + esc(e.note) + '</p>' : '');
        document.querySelectorAll('#guide-sidebar .help-sidebar-item').forEach((b, i) => {
            b.classList.toggle('active', i === index);
        });
        body.scrollTop = 0;
    }

    // بناء القائمة الجانبية مجمّعة حسب الفئة
    function buildSidebar() {
        const side = document.getElementById('guide-sidebar');
        if (!side) return;
        let lastCat = '';
        GUIDE_DATA.forEach((e, i) => {
            if (e.cat !== lastCat) {
                const h = document.createElement('div');
                h.className = 'help-sidebar-label';
                h.textContent = e.cat;
                side.appendChild(h);
                lastCat = e.cat;
            }
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'help-sidebar-item';
            btn.textContent = e.name;
            btn.addEventListener('click', () => showEntry(i));
            side.appendChild(btn);
        });
    }

    function open() {
        document.getElementById('guide-modal').style.display = 'flex';
    }
    function close() {
        document.getElementById('guide-modal').style.display = 'none';
    }

    function init() {
        buildSidebar();
        showEntry(0);
        const openBtn = document.getElementById('btn-guide');
        if (openBtn) openBtn.addEventListener('click', open);
        const closeBtn = document.getElementById('btn-guide-close');
        if (closeBtn) closeBtn.addEventListener('click', close);
        const overlay = document.getElementById('guide-modal');
        if (overlay) overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
    }

    document.addEventListener('DOMContentLoaded', init);

    return { open, close };
})();
